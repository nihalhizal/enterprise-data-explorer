import { describe, expect, it } from 'vitest';
import { DEFAULT_QUERY, queryToSearch, resolveUrlQuery } from './queryUrl';

describe('resolveUrlQuery', () => {
  it('returns the default query for an empty URL', () => {
    expect(resolveUrlQuery('')).toEqual({ query: DEFAULT_QUERY, ignored: [] });
  });

  it('keeps valid parameters and drops invalid ones', () => {
    const { query, ignored } = resolveUrlQuery('?page=0&sort=amount.desc&stauts=x&status=delayed');
    expect(query.sort).toEqual([{ field: 'amount', direction: 'desc' }]);
    expect(query.filters).toEqual([{ type: 'enum', field: 'status', values: ['delayed'] }]);
    expect(query.pageIndex).toBe(0);
    expect(ignored.map((issue) => issue.param).sort()).toEqual(['page', 'stauts']);
  });
});

describe('queryToSearch', () => {
  it('is empty for the default query', () => {
    expect(queryToSearch(DEFAULT_QUERY)).toBe('');
  });

  it('keeps commas readable and round-trips', () => {
    const { query } = resolveUrlQuery('?sort=amount.desc,id.asc&region=Europe,Africa');
    const search = queryToSearch(query);
    expect(search).toBe('?sort=amount.desc,id.asc&region=Europe,Africa');
    expect(resolveUrlQuery(search).query).toEqual(query);
  });
});
