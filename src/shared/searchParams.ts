/**
 * Human-readable URL encoding of an {@link OrderQuery}. The same format is
 * used for API requests and for the browser address bar, so any view can be
 * shared as a link and replayed against the API.
 *
 *   ?page=2&pageSize=500&sort=amount.desc,id.asc&q=freight
 *   &status=delivered,delayed        enum   → any of the values
 *   &customer=group                  text   → contains (case-insensitive)
 *   &amount=100..500 | 100.. | ..500 | 250   number range (inclusive)
 *   &createdAt=2025-01-01..2025-06-30         date range (inclusive)
 *
 * `page` is 1-based for readability; the query model uses a 0-based index.
 */
import { DATE_FIELDS, ENUM_FIELDS, NUMBER_FIELDS, TEXT_FIELDS } from './orders.ts';
import { DEFAULT_PAGE_SIZE, orderQuerySchema, type Filter, type OrderQuery } from './query.ts';

export const RESERVED_PARAMS = {
  page: 'page',
  pageSize: 'pageSize',
  sort: 'sort',
  search: 'q',
} as const;

const RANGE_SEPARATOR = '..';
const LIST_SEPARATOR = ',';
const SORT_DIRECTION_SEPARATOR = '.';

export interface QueryIssue {
  /** The URL parameter the problem belongs to. */
  param: string;
  message: string;
}

export type ParseOrderSearchParamsResult =
  { success: true; query: OrderQuery } | { success: false; issues: QueryIssue[] };

const isField = <F extends string>(fields: readonly F[], key: string): key is F =>
  (fields as readonly string[]).includes(key);

export function parseOrderSearchParams(params: URLSearchParams): ParseOrderSearchParamsResult {
  const issues: QueryIssue[] = [];
  const input: Record<string, unknown> = {};
  const filters: unknown[] = [];
  const filterParams: string[] = [];

  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (params.getAll(key).length > 1) {
      issues.push({ param: key, message: 'Parameter must appear only once' });
    }
  }

  for (const [key, rawValue] of params) {
    const value = rawValue.trim();
    // Empty values mean "not set", so `?q=` is the same as no `q` at all.
    if (value === '') continue;

    switch (key) {
      case RESERVED_PARAMS.page: {
        const page = Number(value);
        if (Number.isInteger(page) && page >= 1) input['pageIndex'] = page - 1;
        else issues.push({ param: key, message: 'Must be a whole number of 1 or more' });
        continue;
      }
      case RESERVED_PARAMS.pageSize:
        input['pageSize'] = Number(value);
        continue;
      case RESERVED_PARAMS.sort:
        input['sort'] = value.split(LIST_SEPARATOR).map((part) => {
          const [field, direction] = part.trim().split(SORT_DIRECTION_SEPARATOR);
          return { field, direction };
        });
        continue;
      case RESERVED_PARAMS.search:
        input['search'] = value;
        continue;
    }

    const filter = parseFilterParam(key, value);
    if (filter === undefined) {
      issues.push({ param: key, message: `Unknown parameter "${key}"` });
    } else if (filter === INVALID_NUMBER) {
      issues.push({ param: key, message: 'Must be a number or a range such as 10..250' });
    } else {
      filters.push(filter);
      filterParams.push(key);
    }
  }
  if (filters.length > 0) input['filters'] = filters;

  const result = orderQuerySchema.safeParse(input);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const [head, index] = issue.path;
      const param =
        head === 'search'
          ? RESERVED_PARAMS.search
          : head === 'filters' && typeof index === 'number'
            ? (filterParams[index] ?? 'filters')
            : String(head ?? 'query');
      issues.push({ param, message: issue.message });
    }
  }

  if (issues.length > 0 || !result.success) return { success: false, issues: dedupe(issues) };
  return { success: true, query: result.data };
}

const INVALID_NUMBER = Symbol('invalid number');

/** A single value is used as both bounds, so one bad value can fail twice. */
function dedupe(issues: QueryIssue[]): QueryIssue[] {
  const seen = new Set<string>();
  return issues.filter(({ param, message }) => {
    const key = `${param}\u0000${message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseFilterParam(key: string, value: string): unknown {
  if (isField(TEXT_FIELDS, key)) {
    return { type: 'text', field: key, value };
  }
  if (isField(ENUM_FIELDS, key)) {
    return {
      type: 'enum',
      field: key,
      values: value.split(LIST_SEPARATOR).map((v) => v.trim()),
    };
  }
  if (isField(NUMBER_FIELDS, key)) {
    const [min, max] = splitRange(value).map(toNumber);
    if (Number.isNaN(min) || Number.isNaN(max)) return INVALID_NUMBER;
    return { type: 'number', field: key, min, max };
  }
  if (isField(DATE_FIELDS, key)) {
    const [from, to] = splitRange(value);
    return { type: 'date', field: key, from, to };
  }
  return undefined;
}

/** `"a..b"` → `[a, b]`, `"a.."` → `[a, undefined]`, `"a"` → `[a, a]`. */
function splitRange(value: string): [string | undefined, string | undefined] {
  const separatorAt = value.indexOf(RANGE_SEPARATOR);
  if (separatorAt === -1) return [value, value];
  const from = value.slice(0, separatorAt).trim();
  const to = value.slice(separatorAt + RANGE_SEPARATOR.length).trim();
  return [from === '' ? undefined : from, to === '' ? undefined : to];
}

function toNumber(value: string | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

/** Serializes a query, omitting defaults so URLs stay short and canonical. */
export function orderQueryToSearchParams(query: OrderQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.pageIndex > 0) params.set(RESERVED_PARAMS.page, String(query.pageIndex + 1));
  if (query.pageSize !== DEFAULT_PAGE_SIZE) {
    params.set(RESERVED_PARAMS.pageSize, String(query.pageSize));
  }
  if (query.sort.length > 0) {
    params.set(
      RESERVED_PARAMS.sort,
      query.sort
        .map(({ field, direction }) => `${field}${SORT_DIRECTION_SEPARATOR}${direction}`)
        .join(LIST_SEPARATOR),
    );
  }
  if (query.search !== '') params.set(RESERVED_PARAMS.search, query.search);
  for (const filter of query.filters) {
    params.set(filter.field, serializeFilterValue(filter));
  }
  return params;
}

function serializeFilterValue(filter: Filter): string {
  switch (filter.type) {
    case 'text':
      return filter.value;
    case 'enum':
      return filter.values.join(LIST_SEPARATOR);
    case 'number':
      return serializeRange(filter.min, filter.max);
    case 'date':
      return serializeRange(filter.from, filter.to);
  }
}

function serializeRange(from: string | number | undefined, to: string | number | undefined) {
  if (from !== undefined && from === to) return String(from);
  return `${from ?? ''}${RANGE_SEPARATOR}${to ?? ''}`;
}
