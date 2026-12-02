// @vitest-environment node
import {
  DATE_FIELDS,
  ENUM_DOMAINS,
  ENUM_FIELDS,
  NUMBER_FIELDS,
  ORDER_FIELDS,
  SEARCHABLE_FIELDS,
  TEXT_FIELDS,
  type Order,
} from '../../shared/orders.ts';
import {
  orderQuerySchema,
  type Filter,
  type OrderQuery,
  type OrderQueryInput,
} from '../../shared/query.ts';
import { describe, expect, it } from 'vitest';
import { generateOrders } from '../data/generateOrders.ts';
import { createRandom, pick, randomInt, type Random } from '../data/random.ts';
import { buildSortIndex, createOrderStore, sortMatches } from './orderStore.ts';

const q = (input: OrderQueryInput = {}): OrderQuery => orderQuerySchema.parse(input);
const ids = (rows: readonly Order[]) => rows.map((row) => row.id);

let nextId = 1;
function makeOrder(overrides: Partial<Order> = {}): Order {
  const id = `T-${String(nextId++).padStart(3, '0')}`;
  return {
    id,
    customer: 'Acme Holdings',
    region: 'Europe',
    country: 'Germany',
    status: 'delivered',
    priority: 'normal',
    category: 'Electronics',
    amount: 100,
    quantity: 1,
    createdAt: '2025-01-01',
    dueAt: '2025-01-08',
    slaDays: 7,
    salesRep: 'Jamie Doe',
    ...overrides,
  };
}

describe('createOrderStore – pagination', () => {
  const rows = Array.from({ length: 25 }, () => makeOrder());
  const store = createOrderStore(rows);

  it('returns rows in dataset order when no sort is given', () => {
    const page = store.query(q({ pageSize: 10 }));
    expect(ids(page.rows)).toEqual(ids(rows.slice(0, 10)));
    expect(page).toMatchObject({
      pageIndex: 0,
      pageSize: 10,
      pageCount: 3,
      totalRows: 25,
      totalUnfiltered: 25,
    });
  });

  it('returns a partial last page', () => {
    const page = store.query(q({ pageSize: 10, pageIndex: 2 }));
    expect(ids(page.rows)).toEqual(ids(rows.slice(20)));
  });

  it('clamps a page index past the end to the last page', () => {
    const page = store.query(q({ pageSize: 10, pageIndex: 99 }));
    expect(page.pageIndex).toBe(2);
    expect(page.rows).toHaveLength(5);
  });

  it('handles an empty dataset', () => {
    const page = createOrderStore([]).query(q({ sort: [{ field: 'amount', direction: 'asc' }] }));
    expect(page).toEqual({
      rows: [],
      pageIndex: 0,
      pageSize: 100,
      pageCount: 1,
      totalRows: 0,
      totalUnfiltered: 0,
    });
  });
});

describe('createOrderStore – sorting', () => {
  const a = makeOrder({ amount: 30, customer: 'item 10' });
  const b = makeOrder({ amount: 10, customer: 'Item 2' });
  const c = makeOrder({ amount: 30, customer: 'item 1' });
  const d = makeOrder({ amount: 20, customer: 'ITEM 2' });
  const store = createOrderStore([a, b, c, d]);

  it('sorts numbers ascending and breaks ties by dataset order', () => {
    const page = store.query(q({ sort: [{ field: 'amount', direction: 'asc' }] }));
    expect(ids(page.rows)).toEqual(ids([b, d, a, c]));
  });

  it('sorts descending while keeping ties in dataset order', () => {
    const page = store.query(q({ sort: [{ field: 'amount', direction: 'desc' }] }));
    expect(ids(page.rows)).toEqual(ids([a, c, d, b]));
  });

  it('sorts text naturally and case-insensitively', () => {
    const page = store.query(q({ sort: [{ field: 'customer', direction: 'asc' }] }));
    // "item 1" < "Item 2" == "ITEM 2" (tie → dataset order) < "item 10"
    expect(ids(page.rows)).toEqual(ids([c, b, d, a]));
  });

  it('applies secondary sort keys to break ties', () => {
    const page = store.query(
      q({
        sort: [
          { field: 'amount', direction: 'desc' },
          { field: 'customer', direction: 'asc' },
        ],
      }),
    );
    expect(ids(page.rows)).toEqual(ids([c, a, d, b]));
  });
});

describe('createOrderStore – filtering and search', () => {
  const berlin = makeOrder({ customer: 'Berlin Freight AG', status: 'delayed', amount: 50 });
  const lagos = makeOrder({
    customer: 'Lagos Trade Ltd',
    region: 'Africa',
    country: 'Nigeria',
    amount: 500,
    createdAt: '2026-03-10',
    salesRep: 'Ada Berlin',
  });
  const tokyo = makeOrder({
    customer: 'Tokyo Parts KK',
    region: 'Asia Pacific',
    country: 'Japan',
    status: 'in_transit',
    amount: 5_000,
    createdAt: '2026-06-01',
  });
  const store = createOrderStore([berlin, lagos, tokyo]);
  const filtered = (...filters: Filter[]) => ids(store.query(q({ filters })).rows);

  it('matches text filters case-insensitively by substring', () => {
    expect(filtered({ type: 'text', field: 'customer', value: 'TRADE' })).toEqual([lagos.id]);
  });

  it('matches enum filters against any of the selected values', () => {
    expect(filtered({ type: 'enum', field: 'status', values: ['delayed', 'in_transit'] })).toEqual([
      berlin.id,
      tokyo.id,
    ]);
  });

  it('treats number bounds as inclusive and allows open ranges', () => {
    expect(filtered({ type: 'number', field: 'amount', min: 50, max: 500 })).toEqual([
      berlin.id,
      lagos.id,
    ]);
    expect(filtered({ type: 'number', field: 'amount', min: 501 })).toEqual([tokyo.id]);
  });

  it('treats date bounds as inclusive', () => {
    expect(filtered({ type: 'date', field: 'createdAt', from: '2026-03-10' })).toEqual([
      lagos.id,
      tokyo.id,
    ]);
    expect(filtered({ type: 'date', field: 'createdAt', to: '2026-03-10' })).toEqual([
      berlin.id,
      lagos.id,
    ]);
  });

  it('combines filters with AND and reports filtered vs. total counts', () => {
    const page = store.query(
      q({
        filters: [
          { type: 'number', field: 'amount', min: 100 },
          { type: 'enum', field: 'region', values: ['Africa', 'Europe'] },
        ],
      }),
    );
    expect(ids(page.rows)).toEqual([lagos.id]);
    expect(page.totalRows).toBe(1);
    expect(page.totalUnfiltered).toBe(3);
  });

  it('searches across every text column', () => {
    const search = (term: string) => ids(store.query(q({ search: term })).rows);
    expect(search('berlin')).toEqual([berlin.id, lagos.id]); // customer and sales rep
    expect(search('japan')).toEqual([tokyo.id]); // country
    expect(search(lagos.id.toLowerCase())).toEqual([lagos.id]); // id
  });

  it('does not let a search term span two columns', () => {
    // "...KK" (customer) followed by "Japan" (country) must not match "kkjapan".
    expect(ids(store.query(q({ search: 'kkjapan' })).rows)).toEqual([]);
  });

  it('returns an empty page when nothing matches', () => {
    const page = store.query(q({ search: 'no such order' }));
    expect(page).toMatchObject({ rows: [], totalRows: 0, pageCount: 1, pageIndex: 0 });
  });
});

/**
 * Property-style check: compare the optimized engine with a deliberately
 * naive reference implementation on many random queries.
 */
describe('createOrderStore – matches a naive reference implementation', () => {
  const rows = generateOrders({ count: 2_000, seed: 4242 });
  const store = createOrderStore(rows);
  const random = createRandom(31337);

  it('agrees on 300 random queries', () => {
    for (let run = 0; run < 300; run++) {
      const query = randomQuery(random, rows);
      const actual = store.query(query);
      const expected = referenceQuery(rows, query);
      expect({ query, ids: ids(actual.rows), totalRows: actual.totalRows }).toEqual({
        query,
        ids: ids(expected.rows),
        totalRows: expected.totalRows,
      });
      expect(actual.pageIndex).toBe(expected.pageIndex);
    }
  });
});

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function referenceQuery(rows: readonly Order[], query: OrderQuery) {
  const needle = query.search.toLowerCase();
  const matching = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      if (needle && !SEARCHABLE_FIELDS.some((field) => row[field].toLowerCase().includes(needle))) {
        return false;
      }
      return query.filters.every((filter) => {
        switch (filter.type) {
          case 'text':
            return row[filter.field].toLowerCase().includes(filter.value.toLowerCase());
          case 'enum':
            return filter.values.includes(row[filter.field]);
          case 'number':
            return (
              row[filter.field] >= (filter.min ?? -Infinity) &&
              row[filter.field] <= (filter.max ?? Infinity)
            );
          case 'date':
            return (
              (filter.from === undefined || row[filter.field] >= filter.from) &&
              (filter.to === undefined || row[filter.field] <= filter.to)
            );
        }
      });
    });

  matching.sort((x, y) => {
    for (const key of query.sort) {
      const xv = x.row[key.field];
      const yv = y.row[key.field];
      const diff =
        typeof xv === 'number' && typeof yv === 'number'
          ? xv - yv
          : collator.compare(String(xv), String(yv));
      if (diff !== 0) return key.direction === 'asc' ? diff : -diff;
    }
    return x.index - y.index;
  });

  const pageCount = Math.max(1, Math.ceil(matching.length / query.pageSize));
  const pageIndex = Math.min(query.pageIndex, pageCount - 1);
  const start = pageIndex * query.pageSize;
  return {
    rows: matching.slice(start, start + query.pageSize).map(({ row }) => row),
    totalRows: matching.length,
    pageIndex,
  };
}

function randomQuery(random: Random, rows: readonly Order[]): OrderQuery {
  const sample = () => pick(random, rows);
  const filters: Filter[] = [];
  const filterCount = randomInt(random, 0, 3);
  for (let i = 0; i < filterCount; i++) {
    const kind = randomInt(random, 0, 3);
    if (kind === 0) {
      const field = pick(random, TEXT_FIELDS);
      const source = sample()[field];
      const start = randomInt(random, 0, Math.max(0, source.length - 3));
      filters.push({ type: 'text', field, value: source.slice(start, start + 3) });
    } else if (kind === 1) {
      const field = pick(random, ENUM_FIELDS);
      const domain: readonly string[] = ENUM_DOMAINS[field];
      const values = domain.filter(() => random() < 0.5);
      filters.push({
        type: 'enum',
        field,
        values: values.length ? values : [pick(random, domain)],
      });
    } else if (kind === 2) {
      const field = pick(random, NUMBER_FIELDS);
      const [lo, hi] = [sample()[field], sample()[field]].sort((x, y) => x - y) as [number, number];
      const mode = randomInt(random, 0, 2);
      filters.push(
        mode === 0
          ? { type: 'number', field, min: lo }
          : mode === 1
            ? { type: 'number', field, max: hi }
            : { type: 'number', field, min: lo, max: hi },
      );
    } else {
      const field = pick(random, DATE_FIELDS);
      const [from, to] = [sample()[field], sample()[field]].sort() as [string, string];
      filters.push({ type: 'date', field, from, to });
    }
  }

  const sortFields = [...ORDER_FIELDS].sort(() => random() - 0.5).slice(0, randomInt(random, 0, 3));
  const searchSource = sample().customer;

  // The schema allows one filter per field; keep the first one for each field.
  const uniqueFilters = filters.filter(
    (filter, index) => filters.findIndex((other) => other.field === filter.field) === index,
  );

  return q({
    pageSize: pick(random, [1, 7, 50, 100, 1000]),
    pageIndex: randomInt(random, 0, 12),
    sort: sortFields.map((field) => ({
      field,
      direction: random() < 0.5 ? 'asc' : 'desc',
    })),
    search: random() < 0.3 ? searchSource.slice(0, 4) : '',
    filters: uniqueFilters,
  });
}

describe('sortMatches', () => {
  const rows = generateOrders({ count: 3_000, seed: 99 });
  const keys = [
    { index: buildSortIndex(rows, 'status'), descending: false },
    { index: buildSortIndex(rows, 'amount'), descending: true },
  ];
  const reference = (matches: Uint32Array) =>
    [...matches].sort((a, b) => {
      for (const { index, descending } of keys) {
        const diff = (index.rank[a] as number) - (index.rank[b] as number);
        if (diff !== 0) return descending ? -diff : diff;
      }
      return a - b;
    });

  // Many matches use the counting (radix) sort, a few use a comparison sort.
  it.each([
    ['radix sort', 3_000, 1],
    ['comparison sort', 40, 71],
  ])('orders matches like a comparison by rank (%s)', (_, count, step) => {
    const matches = Uint32Array.from({ length: count }, (__, i) => i * step);
    const input = matches.slice();
    expect([...sortMatches(matches, keys)]).toEqual(reference(matches));
    // The input array is left untouched.
    expect(matches).toEqual(input);
  });
});
