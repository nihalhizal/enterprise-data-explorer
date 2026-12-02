import type { OrderQuery } from '@shared/query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { queryToSearch, resolveUrlQuery, type ResolvedUrlQuery } from './queryUrl';

/** Fired after this app changes the URL, since pushState does not emit popstate. */
const URL_CHANGE_EVENT = 'app:urlchange';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(URL_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(URL_CHANGE_EVENT, onChange);
  };
}

const getSearch = () => window.location.search;

export type QueryUpdate = OrderQuery | ((current: OrderQuery) => OrderQuery);

export interface SetQueryOptions {
  /**
   * Replace the current history entry instead of adding one. Use it for
   * corrections (clamped page, cleaned-up URL) the user did not ask for.
   */
  replace?: boolean;
}

export interface UrlOrderQuery extends ResolvedUrlQuery {
  setQuery: (update: QueryUpdate, options?: SetQueryOptions) => void;
}

/**
 * The URL is the single source of truth for the table query, so views can be
 * bookmarked and shared, and the browser's back/forward buttons work.
 */
export function useUrlOrderQuery(): UrlOrderQuery {
  const search = useSyncExternalStore(subscribe, getSearch, getSearch);
  const resolved = useMemo(() => resolveUrlQuery(search), [search]);

  const setQuery = useCallback((update: QueryUpdate, options: SetQueryOptions = {}) => {
    // Read the latest URL rather than a captured render value, so quick
    // successive updates compose correctly.
    const current = resolveUrlQuery(window.location.search).query;
    const next = typeof update === 'function' ? update(current) : update;
    const nextSearch = queryToSearch(next);
    if (nextSearch === window.location.search) return;

    const url = `${window.location.pathname}${nextSearch}${window.location.hash}`;
    if (options.replace) window.history.replaceState(window.history.state, '', url);
    else window.history.pushState(window.history.state, '', url);
    window.dispatchEvent(new Event(URL_CHANGE_EVENT));
  }, []);

  return { ...resolved, setQuery };
}
