import { describe, expect, it } from 'vitest';
import { fromSortingState, toSortingState } from './sorting';

describe('sorting state mapping', () => {
  it('round-trips between query sort keys and table sorting state', () => {
    const sort = [
      { field: 'amount', direction: 'desc' },
      { field: 'id', direction: 'asc' },
    ] as const;
    expect(toSortingState(sort)).toEqual([
      { id: 'amount', desc: true },
      { id: 'id', desc: false },
    ]);
    expect(fromSortingState(toSortingState(sort))).toEqual(sort);
  });

  it('drops unknown columns and keeps at most three keys', () => {
    expect(
      fromSortingState([
        { id: 'nope', desc: false },
        { id: 'a', desc: false },
        { id: 'amount', desc: false },
        { id: 'id', desc: true },
        { id: 'status', desc: false },
        { id: 'region', desc: false },
      ]).map((key) => key.field),
    ).toEqual(['amount', 'id', 'status']);
  });
});
