import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, orderQuerySchema } from './query.ts';

describe('orderQuerySchema', () => {
  it('fills in defaults for an empty query', () => {
    expect(orderQuerySchema.parse({})).toEqual({
      pageIndex: 0,
      pageSize: DEFAULT_PAGE_SIZE,
      sort: [],
      search: '',
      filters: [],
    });
  });

  it('accepts a query using every filter type', () => {
    const result = orderQuerySchema.safeParse({
      pageIndex: 3,
      pageSize: 500,
      sort: [
        { field: 'amount', direction: 'desc' },
        { field: 'id', direction: 'asc' },
      ],
      search: '  kestrel ',
      filters: [
        { type: 'text', field: 'customer', value: 'group' },
        { type: 'enum', field: 'status', values: ['delivered', 'delayed'] },
        { type: 'number', field: 'amount', min: 100 },
        { type: 'date', field: 'createdAt', from: '2025-01-01', to: '2025-12-31' },
      ],
    });
    expect(result.success).toBe(true);
    expect(result.data?.search).toBe('kestrel');
  });

  it.each([
    ['negative page index', { pageIndex: -1 }],
    ['fractional page index', { pageIndex: 1.5 }],
    ['page size above the limit', { pageSize: MAX_PAGE_SIZE + 1 }],
    ['zero page size', { pageSize: 0 }],
    ['unknown sort field', { sort: [{ field: 'secret', direction: 'asc' }] }],
    [
      'duplicate sort field',
      {
        sort: [
          { field: 'amount', direction: 'asc' },
          { field: 'amount', direction: 'desc' },
        ],
      },
    ],
    [
      'more than three sort keys',
      {
        sort: ['id', 'amount', 'status', 'region'].map((field) => ({ field, direction: 'asc' })),
      },
    ],
    ['search longer than 100 chars', { search: 'x'.repeat(101) }],
    [
      'text filter on a numeric field',
      { filters: [{ type: 'text', field: 'amount', value: '1' }] },
    ],
    ['blank text filter', { filters: [{ type: 'text', field: 'customer', value: '   ' }] }],
    [
      'enum value outside the domain',
      { filters: [{ type: 'enum', field: 'status', values: ['lost'] }] },
    ],
    [
      'enum value from another field',
      { filters: [{ type: 'enum', field: 'status', values: ['Europe'] }] },
    ],
    ['empty enum filter', { filters: [{ type: 'enum', field: 'region', values: [] }] }],
    ['number filter without bounds', { filters: [{ type: 'number', field: 'quantity' }] }],
    [
      'number filter with min > max',
      { filters: [{ type: 'number', field: 'quantity', min: 10, max: 5 }] },
    ],
    ['invalid calendar date', { filters: [{ type: 'date', field: 'dueAt', from: '2026-02-30' }] }],
    [
      'two filters on the same field',
      {
        filters: [
          { type: 'number', field: 'amount', min: 1 },
          { type: 'number', field: 'amount', max: 9 },
        ],
      },
    ],
    [
      'date filter with from > to',
      { filters: [{ type: 'date', field: 'dueAt', from: '2026-02-02', to: '2026-02-01' }] },
    ],
  ])('rejects %s', (_label, input) => {
    expect(orderQuerySchema.safeParse(input).success).toBe(false);
  });
});
