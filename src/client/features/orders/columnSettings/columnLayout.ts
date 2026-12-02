import { ORDER_FIELDS, type OrderField } from '@shared/orders';
import * as z from 'zod/mini';
import { DEFAULT_COLUMN_ORDER, ORDER_COLUMNS } from '../columns';

export const MIN_COLUMN_WIDTH = 72;
export const MAX_COLUMN_WIDTH = 480;
/** Step for resizing a column from the keyboard. */
export const COLUMN_WIDTH_STEP = 16;

/**
 * How the user arranged the table's columns. A personal preference, so it is
 * kept in localStorage rather than in the (shareable) URL.
 */
export interface ColumnLayout {
  /** Every column exactly once, in display order; pinned columns come first. */
  order: OrderField[];
  hidden: OrderField[];
  /** Columns stuck to the left edge while scrolling horizontally. */
  pinned: OrderField[];
  /** Widths the user changed; other columns use their default width. */
  widths: Partial<Record<OrderField, number>>;
}

const isField = (value: string): value is OrderField =>
  (ORDER_FIELDS as readonly string[]).includes(value);

export const clampWidth = (width: number): number =>
  Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.round(width)));

export const defaultWidth = (field: OrderField): number => ORDER_COLUMNS[field].width;

export const DEFAULT_COLUMN_LAYOUT: ColumnLayout = normalizeLayout({
  order: DEFAULT_COLUMN_ORDER,
  hidden: [],
  pinned: [],
  widths: {},
});

/**
 * Repairs any layout into a valid one: unknown columns are dropped, missing
 * ones appended, pinned columns moved to the front, and widths clamped. Also
 * keeps at least one column visible.
 */
export function normalizeLayout(layout: {
  order: readonly string[];
  hidden: readonly string[];
  pinned: readonly string[];
  widths: Readonly<Record<string, number | undefined>>;
}): ColumnLayout {
  const known = [...new Set(layout.order.filter(isField))];
  const all = [...known, ...DEFAULT_COLUMN_ORDER.filter((field) => !known.includes(field))];
  const pinnedSet = new Set(layout.pinned.filter(isField));
  const hiddenSet = new Set(layout.hidden.filter(isField));
  if (hiddenSet.size >= all.length) hiddenSet.clear();

  const widths: Partial<Record<OrderField, number>> = {};
  for (const field of all) {
    const width = layout.widths[field];
    if (typeof width === 'number' && Number.isFinite(width)) {
      const clamped = clampWidth(width);
      if (clamped !== defaultWidth(field)) widths[field] = clamped;
    }
  }

  const order = [
    ...all.filter((field) => pinnedSet.has(field)),
    ...all.filter((field) => !pinnedSet.has(field)),
  ];
  return {
    order,
    hidden: order.filter((field) => hiddenSet.has(field)),
    pinned: order.filter((field) => pinnedSet.has(field)),
    widths,
  };
}

export const isPinned = (layout: ColumnLayout, field: OrderField) => layout.pinned.includes(field);

export const isHidden = (layout: ColumnLayout, field: OrderField) => layout.hidden.includes(field);

export const visibleColumns = (layout: ColumnLayout): OrderField[] =>
  layout.order.filter((field) => !isHidden(layout, field));

export const columnWidth = (layout: ColumnLayout, field: OrderField): number =>
  layout.widths[field] ?? defaultWidth(field);

export type MoveDirection = -1 | 1;

/** Columns move within their group: pinned columns stay before unpinned ones. */
export function canMove(layout: ColumnLayout, field: OrderField, direction: MoveDirection) {
  const index = layout.order.indexOf(field);
  const neighbour = layout.order[index + direction];
  return neighbour !== undefined && isPinned(layout, neighbour) === isPinned(layout, field);
}

export function moveColumn(
  layout: ColumnLayout,
  field: OrderField,
  direction: MoveDirection,
): ColumnLayout {
  if (!canMove(layout, field, direction)) return layout;
  const order = [...layout.order];
  const index = order.indexOf(field);
  [order[index], order[index + direction]] = [order[index + direction] as OrderField, field];
  return normalizeLayout({ ...layout, order });
}

/** False for the last visible column: the table always shows at least one. */
export const canHide = (layout: ColumnLayout, field: OrderField) =>
  isHidden(layout, field) || visibleColumns(layout).length > 1;

export function setHidden(layout: ColumnLayout, field: OrderField, hidden: boolean): ColumnLayout {
  if (hidden && !canHide(layout, field)) return layout;
  const rest = layout.hidden.filter((item) => item !== field);
  return normalizeLayout({ ...layout, hidden: hidden ? [...rest, field] : rest });
}

/**
 * A newly pinned column joins the end of the pinned group; an unpinned one
 * becomes the first unpinned column. Either way it stays next to the boundary.
 */
export function setPinned(layout: ColumnLayout, field: OrderField, pinned: boolean): ColumnLayout {
  const pinnedRest = layout.pinned.filter((item) => item !== field);
  const others = layout.order.filter((item) => item !== field && !pinnedRest.includes(item));
  return normalizeLayout({
    ...layout,
    order: [...pinnedRest, field, ...others],
    pinned: pinned ? [...pinnedRest, field] : pinnedRest,
  });
}

/** `null` restores the default width. */
export function setWidth(
  layout: ColumnLayout,
  field: OrderField,
  width: number | null,
): ColumnLayout {
  const widths = Object.fromEntries(Object.entries(layout.widths).filter(([key]) => key !== field));
  return normalizeLayout({
    ...layout,
    widths: width === null ? widths : { ...widths, [field]: width },
  });
}

export const isDefaultLayout = (layout: ColumnLayout): boolean =>
  JSON.stringify(layout) === JSON.stringify(DEFAULT_COLUMN_LAYOUT);

const STORAGE_VERSION = 1;

const storedLayoutSchema = z.object({
  version: z.literal(STORAGE_VERSION),
  order: z.array(z.string()),
  hidden: z.array(z.string()),
  pinned: z.array(z.string()),
  widths: z.record(z.string(), z.number()),
});

export const serializeLayout = (layout: ColumnLayout): string =>
  JSON.stringify({ version: STORAGE_VERSION, ...layout });

/** Reads a stored layout; anything unreadable falls back to the default. */
export function parseStoredLayout(raw: string | null): ColumnLayout {
  if (raw === null) return DEFAULT_COLUMN_LAYOUT;
  try {
    const parsed = storedLayoutSchema.safeParse(JSON.parse(raw));
    return parsed.success ? normalizeLayout(parsed.data) : DEFAULT_COLUMN_LAYOUT;
  } catch {
    return DEFAULT_COLUMN_LAYOUT;
  }
}
