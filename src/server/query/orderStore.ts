import {
  ORDER_FIELDS,
  SEARCHABLE_FIELDS,
  TEXT_FIELDS,
  type Order,
  type OrderField,
  type TextField,
} from '../../shared/orders.ts';
import type { Filter, OrderPage, OrderQuery, SortKey } from '../../shared/query.ts';

/**
 * In-memory query engine over an immutable list of orders.
 *
 * Design notes
 * - For every field that is sorted on, we lazily build (once) a dense rank per
 *   row and the row order for ascending and descending direction. Ranks are
 *   computed over *distinct* values, so the expensive string comparison runs
 *   on a few thousand values instead of every row, and rows are then placed
 *   with a counting sort.
 * - Single-key sorts walk the cached order and test the filters, so they cost
 *   O(n) with no sorting at query time. Multi-key sorts compare integer ranks.
 * - Ties are always broken by original row position, so every query result is
 *   deterministic and pagination never shows the same row twice.
 */
export interface OrderStore {
  readonly size: number;
  query(query: OrderQuery): OrderPage;
  /**
   * Builds every lazy index up front (sort orders, lower-cased text columns,
   * search text) so the first user request is as fast as later ones.
   */
  warm(): void;
}

interface SortIndex {
  rank: Uint32Array;
  asc: Uint32Array;
  desc: Uint32Array;
}

type RowPredicate = (rowIndex: number) => boolean;

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function createOrderStore(rows: readonly Order[]): OrderStore {
  const size = rows.length;
  const sortIndexes = new Map<OrderField, SortIndex>();
  const lowerCaseColumns = new Map<TextField, string[]>();
  let searchColumn: string[] | undefined;

  function sortIndexFor(field: OrderField): SortIndex {
    let index = sortIndexes.get(field);
    if (!index) {
      index = buildSortIndex(rows, field);
      sortIndexes.set(field, index);
    }
    return index;
  }

  function lowerCaseColumn(field: TextField): string[] {
    let column = lowerCaseColumns.get(field);
    if (!column) {
      column = rows.map((row) => row[field].toLowerCase());
      lowerCaseColumns.set(field, column);
    }
    return column;
  }

  function searchText(): string[] {
    // Joined with a separator that cannot be typed, so a match never spans two fields.
    searchColumn ??= rows.map((row) =>
      SEARCHABLE_FIELDS.map((field) => row[field].toLowerCase()).join('\u0000'),
    );
    return searchColumn;
  }

  function compileFilter(filter: Filter): RowPredicate {
    switch (filter.type) {
      case 'text': {
        const column = lowerCaseColumn(filter.field);
        const needle = filter.value.toLowerCase();
        return (i) => (column[i] as string).includes(needle);
      }
      case 'enum': {
        const allowed = new Set<string>(filter.values);
        const field = filter.field;
        return (i) => allowed.has((rows[i] as Order)[field]);
      }
      case 'number': {
        const { field, min = -Infinity, max = Infinity } = filter;
        return (i) => {
          const value = (rows[i] as Order)[field];
          return value >= min && value <= max;
        };
      }
      case 'date': {
        const { field, from, to } = filter;
        return (i) => {
          const value = (rows[i] as Order)[field];
          return (from === undefined || value >= from) && (to === undefined || value <= to);
        };
      }
    }
  }

  function query({ pageIndex, pageSize, sort, search, filters }: OrderQuery): OrderPage {
    const predicates = filters.map(compileFilter);
    const needle = search.trim().toLowerCase();
    if (needle) {
      const column = searchText();
      predicates.push((i) => (column[i] as string).includes(needle));
    }

    // Base iteration order: the primary sort key's cached order, or row order.
    const primary = sort[0];
    const baseOrder = primary
      ? sortIndexFor(primary.field)[primary.direction === 'asc' ? 'asc' : 'desc']
      : undefined;

    let matches: Uint32Array | undefined;
    let totalRows: number;

    if (predicates.length === 0 && sort.length <= 1) {
      // Fast path: no filtering and no re-sorting, page straight from the base order.
      totalRows = size;
    } else {
      matches = collectMatches(size, baseOrder, predicates);
      totalRows = matches.length;
      if (sort.length > 1) {
        matches.sort(rankComparator(sort.map((key) => [sortIndexFor(key.field).rank, key])));
      }
    }

    const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
    const safePageIndex = Math.min(pageIndex, pageCount - 1);
    const start = safePageIndex * pageSize;
    const end = Math.min(start + pageSize, totalRows);

    const pageRows: Order[] = [];
    for (let position = start; position < end; position++) {
      const rowIndex = matches
        ? (matches[position] as number)
        : baseOrder
          ? (baseOrder[position] as number)
          : position;
      pageRows.push(rows[rowIndex] as Order);
    }

    return {
      rows: pageRows,
      pageIndex: safePageIndex,
      pageSize,
      pageCount,
      totalRows,
      totalUnfiltered: size,
    };
  }

  function warm(): void {
    for (const field of ORDER_FIELDS) sortIndexFor(field);
    for (const field of TEXT_FIELDS) lowerCaseColumn(field);
    searchText();
  }

  return { size, query, warm };
}

function collectMatches(
  size: number,
  order: Uint32Array | undefined,
  predicates: readonly RowPredicate[],
): Uint32Array {
  const out = new Uint32Array(size);
  let count = 0;
  for (let position = 0; position < size; position++) {
    const rowIndex = order ? (order[position] as number) : position;
    let keep = true;
    for (const predicate of predicates) {
      if (!predicate(rowIndex)) {
        keep = false;
        break;
      }
    }
    if (keep) out[count++] = rowIndex;
  }
  return out.subarray(0, count);
}

function rankComparator(keys: readonly (readonly [Uint32Array, SortKey])[]) {
  return (a: number, b: number): number => {
    for (const [rank, key] of keys) {
      const diff = (rank[a] as number) - (rank[b] as number);
      if (diff !== 0) return key.direction === 'asc' ? diff : -diff;
    }
    return a - b;
  };
}

export function buildSortIndex(rows: readonly Order[], field: OrderField): SortIndex {
  const size = rows.length;
  const values = rows.map((row) => row[field]);

  const distinct = [...new Set(values)];
  if (typeof distinct[0] === 'number') {
    (distinct as number[]).sort((a, b) => a - b);
  } else {
    (distinct as string[]).sort(collator.compare);
  }

  // Dense ranks: values the collator considers equal share a rank.
  const rankOf = new Map<string | number, number>();
  let currentRank = -1;
  let previous: string | number | undefined;
  for (const value of distinct) {
    const isNewRank =
      previous === undefined ||
      (typeof value === 'number'
        ? value !== previous
        : collator.compare(value, previous as string) !== 0);
    if (isNewRank) currentRank++;
    rankOf.set(value, currentRank);
    previous = value;
  }
  const rankCount = currentRank + 1;

  const rank = new Uint32Array(size);
  const bucketSizes = new Uint32Array(rankCount + 1);
  for (let i = 0; i < size; i++) {
    const r = rankOf.get(values[i] as string | number) as number;
    rank[i] = r;
    bucketSizes[r + 1] = (bucketSizes[r + 1] as number) + 1;
  }

  // Counting sort, stable by row index. `starts[r]` is where rank r begins.
  const starts = new Uint32Array(rankCount + 1);
  for (let r = 1; r <= rankCount; r++) {
    starts[r] = (starts[r - 1] as number) + (bucketSizes[r] as number);
  }
  const asc = new Uint32Array(size);
  const cursor = starts.slice();
  for (let i = 0; i < size; i++) {
    const r = rank[i] as number;
    asc[cursor[r] as number] = i;
    cursor[r] = (cursor[r] as number) + 1;
  }

  // Descending: ranks high to low, but rows inside a rank stay in ascending
  // row order so ties break the same way in both directions.
  const desc = new Uint32Array(size);
  let write = 0;
  for (let r = rankCount - 1; r >= 0; r--) {
    const bucketEnd = r + 1 < rankCount ? (starts[r + 1] as number) : size;
    for (let p = starts[r] as number; p < bucketEnd; p++) {
      desc[write++] = asc[p] as number;
    }
  }

  return { rank, asc, desc };
}
