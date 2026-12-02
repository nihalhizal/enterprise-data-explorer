import { orderQuerySchema, type OrderQuery } from '@shared/query';
import {
  orderQueryToSearchParams,
  parseOrderSearchParams,
  type QueryIssue,
} from '@shared/searchParams';

export const DEFAULT_QUERY: OrderQuery = orderQuerySchema.parse({});

export interface ResolvedUrlQuery {
  query: OrderQuery;
  /** Parameters that were invalid and therefore ignored. */
  ignored: QueryIssue[];
}

/**
 * Reads a query from a URL search string. A shared link with one bad
 * parameter should still open the view, so invalid parameters are dropped
 * (and reported) instead of rejecting the whole URL.
 */
export function resolveUrlQuery(search: string): ResolvedUrlQuery {
  const params = new URLSearchParams(search);
  const ignored: QueryIssue[] = [];

  // Each pass removes at least one parameter, so this always terminates.
  for (;;) {
    const result = parseOrderSearchParams(params);
    if (result.success) return { query: result.query, ignored };

    const before = params.size;
    for (const issue of result.issues) {
      ignored.push(issue);
      params.delete(issue.param);
    }
    if (params.size === before) return { query: DEFAULT_QUERY, ignored };
  }
}

export function queryToSearch(query: OrderQuery): string {
  // Commas are valid in a query string; keeping them literal makes shared links readable
  // (`sort=amount.desc,id.asc` instead of `sort=amount.desc%2Cid.asc`).
  const params = orderQueryToSearchParams(query).toString().replaceAll('%2C', ',');
  return params ? `?${params}` : '';
}
