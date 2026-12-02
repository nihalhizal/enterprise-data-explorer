import {
  DATE_FIELDS,
  ENUM_DOMAINS,
  ENUM_FIELDS,
  NUMBER_FIELDS,
  ORDER_FIELDS,
  SEARCHABLE_FIELDS,
  TEXT_FIELDS,
  type DateField,
  type EnumField,
  type NumberField,
  type Order,
  type OrderField,
  type TextField,
} from '../../shared/orders.ts';
import type { Filter, OrderPage, OrderQuery } from '../../shared/query.ts';

/**
 * In-memory query engine over an immutable list of orders.
 *
 * Design notes
 * - For every field that is sorted on, we lazily build (once) a dense rank per
 *   row and the row order for ascending and descending direction. Ranks are
 *   computed over *distinct* values, so the expensive string comparison runs
 *   on a few thousand values instead of every row, and rows are then placed
 *   with a counting sort.
 * - Without filters, a single-key sort pages straight from the cached order:
 *   no work at query time.
 * - Filters run against compact typed columns (enum codes, numbers, day
 *   numbers) in row order, which keeps memory access sequential. Matches are
 *   then sorted with stable counting sorts over the integer ranks, one pass
 *   per sort key from last to first (LSD radix), so a sort costs
 *   O(matches + distinct values) per key. For few matches over many distinct
 *   values, a comparison sort on the ranks is cheaper and is used instead.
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
  /** Number of distinct ranks. */
  rankCount: number;
  asc: Uint32Array;
  desc: Uint32Array;
}

type RowPredicate = (rowIndex: number) => boolean;

interface CompiledPredicate {
  test: RowPredicate;
  /** Cheap predicates run first, so expensive string scans see fewer rows. */
  cost: number;
}

const DAY_MS = 86_400_000;
const toDayNumber = (isoDate: string): number => Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS;

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function createOrderStore(rows: readonly Order[]): OrderStore {
  const size = rows.length;
  const sortIndexes = new Map<OrderField, SortIndex>();
  const lowerCaseColumns = new Map<TextField, string[]>();
  let searchColumn: string[] | undefined;
  const enumColumns = new Map<EnumField, Uint8Array>();
  const numberColumns = new Map<NumberField, Float64Array>();
  const dateColumns = new Map<DateField, Int32Array>();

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

  function enumColumn(field: EnumField): Uint8Array {
    let column = enumColumns.get(field);
    if (!column) {
      const domain: readonly string[] = ENUM_DOMAINS[field];
      const codeOf = new Map(domain.map((value, code) => [value, code]));
      column = Uint8Array.from(rows, (row) => codeOf.get(row[field]) as number);
      enumColumns.set(field, column);
    }
    return column;
  }

  function numberColumn(field: NumberField): Float64Array {
    let column = numberColumns.get(field);
    if (!column) {
      column = Float64Array.from(rows, (row) => row[field]);
      numberColumns.set(field, column);
    }
    return column;
  }

  function dateColumn(field: DateField): Int32Array {
    let column = dateColumns.get(field);
    if (!column) {
      column = Int32Array.from(rows, (row) => toDayNumber(row[field]));
      dateColumns.set(field, column);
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

  function compileFilter(filter: Filter): CompiledPredicate {
    switch (filter.type) {
      case 'text': {
        const column = lowerCaseColumn(filter.field);
        const needle = filter.value.toLowerCase();
        return { cost: 2, test: (i) => (column[i] as string).includes(needle) };
      }
      case 'enum': {
        const column = enumColumn(filter.field);
        const domain: readonly string[] = ENUM_DOMAINS[filter.field];
        const allowed = new Uint8Array(domain.length);
        for (const value of filter.values) {
          const code = domain.indexOf(value);
          if (code >= 0) allowed[code] = 1;
        }
        return { cost: 0, test: (i) => allowed[column[i] as number] === 1 };
      }
      case 'number': {
        const column = numberColumn(filter.field);
        const { min = -Infinity, max = Infinity } = filter;
        return {
          cost: 0,
          test: (i) => {
            const value = column[i] as number;
            return value >= min && value <= max;
          },
        };
      }
      case 'date': {
        const column = dateColumn(filter.field);
        const from = filter.from === undefined ? -Infinity : toDayNumber(filter.from);
        const to = filter.to === undefined ? Infinity : toDayNumber(filter.to);
        return {
          cost: 0,
          test: (i) => {
            const value = column[i] as number;
            return value >= from && value <= to;
          },
        };
      }
    }
  }

  function query({ pageIndex, pageSize, sort, search, filters }: OrderQuery): OrderPage {
    const compiled = filters.map(compileFilter);
    const needle = search.trim().toLowerCase();
    if (needle) {
      const column = searchText();
      compiled.push({ cost: 3, test: (i) => (column[i] as string).includes(needle) });
    }
    const predicates = compiled.sort((a, b) => a.cost - b.cost).map((p) => p.test);

    const primary = sort[0];
    let baseOrder: Uint32Array | undefined;
    let matches: Uint32Array | undefined;
    let totalRows: number;

    if (predicates.length === 0 && sort.length <= 1) {
      // Fast path: no filtering and no re-sorting, page straight from the cached order.
      baseOrder = primary
        ? sortIndexFor(primary.field)[primary.direction === 'asc' ? 'asc' : 'desc']
        : undefined;
      totalRows = size;
    } else {
      // Row order: sequential memory access, and the tie-break order for the sort.
      matches = collectMatches(size, predicates);
      totalRows = matches.length;
      if (sort.length > 0) {
        matches = sortMatches(
          matches,
          sort.map((key) => ({
            index: sortIndexFor(key.field),
            descending: key.direction === 'desc',
          })),
        );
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
    for (const field of ENUM_FIELDS) enumColumn(field);
    for (const field of NUMBER_FIELDS) numberColumn(field);
    for (const field of DATE_FIELDS) dateColumn(field);
    searchText();
  }

  return { size, query, warm };
}

/** Row indexes (ascending) of the rows that pass every predicate. */
function collectMatches(size: number, predicates: readonly RowPredicate[]): Uint32Array {
  if (predicates.length === 0) {
    const all = new Uint32Array(size);
    for (let i = 0; i < size; i++) all[i] = i;
    return all;
  }
  const out = new Uint32Array(size);
  let count = 0;
  outer: for (let rowIndex = 0; rowIndex < size; rowIndex++) {
    for (const predicate of predicates) {
      if (!predicate(rowIndex)) continue outer;
    }
    out[count++] = rowIndex;
  }
  return out.subarray(0, count);
}

interface SortPass {
  index: SortIndex;
  descending: boolean;
}

/**
 * Sorts row indexes (given in ascending row order) by the sort keys, breaking
 * ties by row index.
 */
export function sortMatches(matches: Uint32Array, keys: readonly SortPass[]): Uint32Array {
  const count = matches.length;
  // Counting sort costs O(count + distinct values) per key; a comparison sort
  // O(count · log count) in total. Pick the cheaper one.
  const countingCost = keys.reduce((sum, key) => sum + count + key.index.rankCount, 0);
  const comparisonCost = count * Math.log2(Math.max(2, count)) * 2;
  if (comparisonCost < countingCost) {
    return matches.slice().sort((a, b) => {
      for (const { index, descending } of keys) {
        const diff = (index.rank[a] as number) - (index.rank[b] as number);
        if (diff !== 0) return descending ? -diff : diff;
      }
      return a - b;
    });
  }

  // LSD radix: stable counting sort by each key, least significant first.
  let source: Uint32Array = matches;
  let target: Uint32Array = new Uint32Array(count);
  for (let k = keys.length - 1; k >= 0; k--) {
    const { index, descending } = keys[k] as SortPass;
    const { rank, rankCount } = index;
    const starts = new Uint32Array(rankCount + 1);
    for (let i = 0; i < count; i++) {
      const r = rank[source[i] as number] as number;
      const bucket = descending ? rankCount - 1 - r : r;
      starts[bucket + 1] = (starts[bucket + 1] as number) + 1;
    }
    for (let b = 1; b <= rankCount; b++) {
      starts[b] = (starts[b] as number) + (starts[b - 1] as number);
    }
    for (let i = 0; i < count; i++) {
      const rowIndex = source[i] as number;
      const r = rank[rowIndex] as number;
      const bucket = descending ? rankCount - 1 - r : r;
      target[starts[bucket] as number] = rowIndex;
      starts[bucket] = (starts[bucket] as number) + 1;
    }
    // Never write into the caller's array.
    const sorted = target;
    target = source === matches ? new Uint32Array(count) : source;
    source = sorted;
  }
  return source;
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

  return { rank, rankCount, asc, desc };
}
