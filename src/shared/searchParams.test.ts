import { describe, expect, it } from 'vitest';
import { orderQuerySchema, type OrderQuery, type OrderQueryInput } from './query.ts';
import { orderQueryToSearchParams, parseOrderSearchParams } from './searchParams.ts';

const q = (input: OrderQueryInput = {}): OrderQuery => orderQuerySchema.parse(input);
const parse = (search: string) => parseOrderSearchParams(new URLSearchParams(search));

describe('parseOrderSearchParams', () => {
  it('returns the default query for empty params', () => {
    expect(parse('')).toEqual({ success: true, query: q() });
  });

  it('parses every supported parameter', () => {
    const result = parse(
      'page=3&pageSize=500&sort=amount.desc,id.asc&q=freight' +
        '&customer=group&status=delivered,delayed&amount=100..500&quantity=..10' +
        '&slaDays=7&createdAt=2025-01-01..&dueAt=2025-06-30',
    );
    expect(result).toEqual({
      success: true,
      query: q({
        pageIndex: 2,
        pageSize: 500,
        sort: [
          { field: 'amount', direction: 'desc' },
          { field: 'id', direction: 'asc' },
        ],
        search: 'freight',
        filters: [
          { type: 'text', field: 'customer', value: 'group' },
          { type: 'enum', field: 'status', values: ['delivered', 'delayed'] },
          { type: 'number', field: 'amount', min: 100, max: 500 },
          { type: 'number', field: 'quantity', max: 10 },
          { type: 'number', field: 'slaDays', min: 7, max: 7 },
          { type: 'date', field: 'createdAt', from: '2025-01-01' },
          { type: 'date', field: 'dueAt', from: '2025-06-30', to: '2025-06-30' },
        ],
      }),
    });
  });

  it('decodes encoded values such as "&" in enum values', () => {
    const params = new URLSearchParams({ category: 'Food & Beverage,Furniture' });
    expect(parseOrderSearchParams(params)).toMatchObject({
      success: true,
      query: {
        filters: [{ type: 'enum', field: 'category', values: ['Food & Beverage', 'Furniture'] }],
      },
    });
  });

  it('ignores empty values', () => {
    expect(parse('q=&customer=%20%20&page=')).toEqual({ success: true, query: q() });
  });

  it.each([
    ['page=0', 'page'],
    ['page=1.5', 'page'],
    ['page=abc', 'page'],
    ['pageSize=5000', 'pageSize'],
    ['sort=amount.up', 'sort'],
    ['sort=secret.asc', 'sort'],
    ['sort=amount', 'sort'],
    ['status=lost', 'status'],
    ['amount=abc', 'amount'],
    ['amount=10..x', 'amount'],
    ['amount=500..100', 'amount'],
    ['createdAt=2025-13-01', 'createdAt'],
    ['createdAt=2025-02-01..2025-01-01', 'createdAt'],
    ['stauts=delivered', 'stauts'],
    ['q=a&q=b', 'q'],
  ])('reports "%s" as an issue on "%s"', (search, param) => {
    const result = parse(search);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues.every((issue) => issue.param === param)).toBe(true);
    }
  });

  it('reports each problem only once', () => {
    const result = parse('amount=abc');
    expect(result).toEqual({
      success: false,
      issues: [{ param: 'amount', message: 'Must be a number or a range such as 10..250' }],
    });
  });

  it('collects issues from several parameters at once', () => {
    const result = parse('page=0&stauts=x&pageSize=0');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(new Set(result.issues.map((i) => i.param))).toEqual(
        new Set(['page', 'stauts', 'pageSize']),
      );
    }
  });
});

describe('orderQueryToSearchParams', () => {
  it('omits defaults so the default query has an empty URL', () => {
    expect(orderQueryToSearchParams(q()).toString()).toBe('');
  });

  it('writes a readable, canonical URL', () => {
    const params = orderQueryToSearchParams(
      q({
        pageIndex: 1,
        sort: [{ field: 'createdAt', direction: 'desc' }],
        filters: [
          { type: 'enum', field: 'region', values: ['Europe', 'Africa'] },
          { type: 'number', field: 'amount', min: 1000 },
          { type: 'date', field: 'dueAt', from: '2026-01-01', to: '2026-01-31' },
        ],
      }),
    );
    expect(decodeURIComponent(params.toString())).toBe(
      'page=2&sort=createdAt.desc&region=Europe,Africa&amount=1000..&dueAt=2026-01-01..2026-01-31',
    );
  });

  it('round-trips through parseOrderSearchParams', () => {
    const queries: OrderQuery[] = [
      q(),
      q({ pageIndex: 9, pageSize: 1000, search: 'a b & c' }),
      q({
        sort: [
          { field: 'status', direction: 'asc' },
          { field: 'amount', direction: 'desc' },
          { field: 'id', direction: 'asc' },
        ],
        filters: [
          { type: 'text', field: 'salesRep', value: "O'Neil, Jr." },
          { type: 'enum', field: 'category', values: ['Food & Beverage'] },
          { type: 'number', field: 'amount', min: 0.5, max: 0.5 },
          { type: 'number', field: 'quantity', max: -1 },
          { type: 'date', field: 'createdAt', to: '2024-12-31' },
        ],
      }),
    ];
    for (const query of queries) {
      const params = new URLSearchParams(orderQueryToSearchParams(query).toString());
      expect(parseOrderSearchParams(params)).toEqual({ success: true, query });
    }
  });
});
