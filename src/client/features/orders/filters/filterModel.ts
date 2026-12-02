import {
  DATE_FIELDS,
  ENUM_DOMAINS,
  ENUM_FIELDS,
  NUMBER_FIELDS,
  TEXT_FIELDS,
  type DateField,
  type EnumField,
  type NumberField,
  type OrderField,
  type TextField,
} from '@shared/orders';
import { filterSchema, MAX_TEXT_LENGTH, type Filter } from '@shared/query';
import {
  formatCurrencyCompact,
  formatDate,
  formatEnumLabel,
  formatInteger,
} from '@client/lib/format';
import { ORDER_COLUMNS } from '../columns';

export type FilterKind = Filter['type'];

const includes = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

export function filterKindOf(field: OrderField): FilterKind {
  if (includes(TEXT_FIELDS, field)) return 'text';
  if (includes(ENUM_FIELDS, field)) return 'enum';
  if (includes(NUMBER_FIELDS, field)) return 'number';
  return 'date';
}

/** Form state for editing one filter. Inputs hold strings until they are validated. */
export type FilterDraft =
  | { kind: 'text'; field: TextField; value: string }
  | { kind: 'enum'; field: EnumField; values: string[] }
  | { kind: 'number'; field: NumberField; min: string; max: string }
  | { kind: 'date'; field: DateField; from: string; to: string };

export type DraftErrors = Partial<
  Record<'value' | 'values' | 'min' | 'max' | 'from' | 'to', string>
>;

export type BuildFilterResult = { ok: true; filter: Filter } | { ok: false; errors: DraftErrors };

/** A draft for `field`, prefilled from its current filter when there is one. */
export function draftFor(field: OrderField, current?: Filter): FilterDraft {
  if (includes(TEXT_FIELDS, field)) {
    return { kind: 'text', field, value: current?.type === 'text' ? current.value : '' };
  }
  if (includes(ENUM_FIELDS, field)) {
    return { kind: 'enum', field, values: current?.type === 'enum' ? [...current.values] : [] };
  }
  if (includes(NUMBER_FIELDS, field)) {
    return {
      kind: 'number',
      field,
      min: current?.type === 'number' && current.min !== undefined ? String(current.min) : '',
      max: current?.type === 'number' && current.max !== undefined ? String(current.max) : '',
    };
  }
  if (includes(DATE_FIELDS, field)) {
    return {
      kind: 'date',
      field,
      from: current?.type === 'date' ? (current.from ?? '') : '',
      to: current?.type === 'date' ? (current.to ?? '') : '',
    };
  }
  throw new Error(`Unknown field "${String(field)}"`);
}

/** Validates a draft with messages written for people, then checks it against the shared schema. */
export function buildFilter(draft: FilterDraft): BuildFilterResult {
  const errors: DraftErrors = {};
  let candidate: Filter;

  switch (draft.kind) {
    case 'text': {
      const value = draft.value.trim();
      if (value === '') errors.value = 'Enter some text to match.';
      else if (value.length > MAX_TEXT_LENGTH) {
        errors.value = `Use at most ${MAX_TEXT_LENGTH} characters.`;
      }
      candidate = { type: 'text', field: draft.field, value };
      break;
    }
    case 'enum': {
      if (draft.values.length === 0) errors.values = 'Select at least one value.';
      // Keep the domain order so URLs and chips are stable regardless of click order.
      const domain: readonly string[] = ENUM_DOMAINS[draft.field];
      const values = domain.filter((value) => draft.values.includes(value));
      candidate = { type: 'enum', field: draft.field, values };
      break;
    }
    case 'number': {
      const min = parseNumber(draft.min);
      const max = parseNumber(draft.max);
      if (min === 'invalid') errors.min = 'Enter a number.';
      if (max === 'invalid') errors.max = 'Enter a number.';
      if (min === undefined && max === undefined) {
        errors.min = 'Enter a minimum, a maximum or both.';
      } else if (typeof min === 'number' && typeof max === 'number' && min > max) {
        errors.min = 'The minimum must not be greater than the maximum.';
      }
      candidate = {
        type: 'number',
        field: draft.field,
        ...(typeof min === 'number' ? { min } : {}),
        ...(typeof max === 'number' ? { max } : {}),
      };
      break;
    }
    case 'date': {
      const from = draft.from.trim() || undefined;
      const to = draft.to.trim() || undefined;
      if (from === undefined && to === undefined) {
        errors.from = 'Choose a start date, an end date or both.';
      } else if (from !== undefined && to !== undefined && from > to) {
        errors.from = 'The start date must not be after the end date.';
      }
      candidate = {
        type: 'date',
        field: draft.field,
        ...(from !== undefined ? { from } : {}),
        ...(to !== undefined ? { to } : {}),
      };
      break;
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const parsed = filterSchema.safeParse(candidate);
  if (!parsed.success) {
    // Catches anything the friendly checks above missed (e.g. malformed dates).
    const key =
      draft.kind === 'text'
        ? 'value'
        : draft.kind === 'enum'
          ? 'values'
          : draft.kind === 'number'
            ? 'min'
            : 'from';
    return { ok: false, errors: { [key]: 'This value is not valid.' } };
  }
  return { ok: true, filter: parsed.data };
}

function parseNumber(raw: string): number | undefined | 'invalid' {
  const value = raw.trim();
  if (value === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : 'invalid';
}

/** Adds the filter, replacing any existing filter on the same field in place. */
export function upsertFilter(filters: readonly Filter[], filter: Filter): Filter[] {
  const index = filters.findIndex((f) => f.field === filter.field);
  if (index === -1) return [...filters, filter];
  return filters.map((f, i) => (i === index ? filter : f));
}

export function removeFilter(filters: readonly Filter[], field: OrderField): Filter[] {
  return filters.filter((f) => f.field !== field);
}

const MAX_LISTED_VALUES = 2;

function formatNumberFor(field: NumberField, value: number): string {
  return field === 'amount' ? formatCurrencyCompact(value) : formatInteger(value);
}

/** Short human-readable description of a filter, for chips and announcements. */
export function describeFilter(filter: Filter): { column: string; value: string } {
  const column = ORDER_COLUMNS[filter.field].label;
  switch (filter.type) {
    case 'text':
      return { column, value: `contains “${filter.value}”` };
    case 'enum': {
      const labels = filter.values.map(formatEnumLabel);
      const shown = labels.slice(0, MAX_LISTED_VALUES).join(', ');
      const hidden = labels.length - MAX_LISTED_VALUES;
      return { column, value: hidden > 0 ? `${shown} +${hidden} more` : shown };
    }
    case 'number': {
      const { min, max } = filter;
      const fmt = (value: number) => formatNumberFor(filter.field, value);
      if (min !== undefined && max !== undefined) {
        return { column, value: min === max ? `= ${fmt(min)}` : `${fmt(min)} – ${fmt(max)}` };
      }
      return { column, value: min !== undefined ? `≥ ${fmt(min)}` : `≤ ${fmt(max ?? 0)}` };
    }
    case 'date': {
      const { from, to } = filter;
      if (from !== undefined && to !== undefined) {
        return {
          column,
          value: from === to ? `on ${formatDate(from)}` : `${formatDate(from)} – ${formatDate(to)}`,
        };
      }
      return {
        column,
        value: from !== undefined ? `from ${formatDate(from)}` : `until ${formatDate(to ?? '')}`,
      };
    }
  }
}
