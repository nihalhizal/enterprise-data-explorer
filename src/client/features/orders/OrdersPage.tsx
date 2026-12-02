import type { Order } from '@shared/orders';
import type { SortingState, Updater } from '@tanstack/react-table';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@client/components/ui/Button';
import { formatInteger } from '@client/lib/format';
import type { Filter } from '@shared/query';
import { setWidth } from './columnSettings/columnLayout';
import { useColumnLayout } from './columnSettings/useColumnLayout';
import { DisplaySettings } from './display/DisplaySettings';
import { ROW_HEIGHTS, useDensity } from './display/density';
import { AddFilterButton, FilterChips } from './filters/FilterBar';
import { SearchBox } from './filters/SearchBox';
import { OrdersTable } from './OrdersTable';
import { Pagination } from './Pagination';
import { fromSortingState, toSortingState } from './sorting';
import { describeError } from './describeError';
import { EmptyPanel, ErrorPanel } from './StatusPanels';
import { useOrders } from './useOrders';
import { useUrlOrderQuery } from './useUrlOrderQuery';
import type { QueryIssue } from '@shared/searchParams';

/** Stable empty array: a new `[]` each render would rebuild the table's row model. */
const NO_ROWS: Order[] = [];

export function OrdersPage() {
  const { query, ignored, setQuery } = useUrlOrderQuery();
  const gridHintId = useId();
  const [columnLayout, updateColumnLayout] = useColumnLayout();
  const [density, updateDensity] = useDensity();
  const addFilterRef = useRef<HTMLButtonElement>(null);
  const result = useOrders(query);
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = result;

  // A link with invalid parameters still opens; tell the user what was dropped
  // and rewrite the address bar to the cleaned-up URL.
  const [ignoredNotice, setIgnoredNotice] = useState<QueryIssue[]>(ignored);
  const [lastIgnored, setLastIgnored] = useState(ignored);
  if (ignored !== lastIgnored) {
    // Adjusting state while rendering (instead of in an effect) avoids an extra render pass.
    setLastIgnored(ignored);
    if (ignored.length > 0) setIgnoredNotice(ignored);
  }
  useEffect(() => {
    if (ignored.length > 0) setQuery(query, { replace: true });
  }, [ignored, query, setQuery]);

  // The server clamps out-of-range pages; mirror that in the URL.
  useEffect(() => {
    if (data && !isPlaceholderData && data.pageIndex !== query.pageIndex) {
      setQuery((current) => ({ ...current, pageIndex: data.pageIndex }), { replace: true });
    }
  }, [data, isPlaceholderData, query.pageIndex, setQuery]);

  const sorting = useMemo(() => toSortingState(query.sort), [query.sort]);
  const onSortingChange = (updater: Updater<SortingState>) => {
    const next = typeof updater === 'function' ? updater(sorting) : updater;
    setQuery((current) => ({ ...current, sort: fromSortingState(next), pageIndex: 0 }));
  };

  const onSearch = useCallback(
    (search: string, options: { replace: boolean }) => {
      setQuery((current) => ({ ...current, search, pageIndex: 0 }), options);
    },
    [setQuery],
  );
  const onFiltersChange = (filters: Filter[]) => {
    setQuery((current) => ({ ...current, filters, pageIndex: 0 }));
  };

  const resetSearchAndFilters = () => {
    setQuery((current) => ({ ...current, search: '', filters: [], pageIndex: 0 }));
  };

  const isFiltered = query.search !== '' || query.filters.length > 0;
  const showEmpty = data !== undefined && !isPlaceholderData && data.totalRows === 0;

  return (
    <section aria-labelledby="orders-heading" className="flex flex-1 flex-col gap-4 lg:min-h-0">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 id="orders-heading" className="text-ink text-xl font-semibold">
            Orders
          </h1>
          <p className="text-ink-muted mt-1 text-sm">
            Fictional shipment orders. All data is synthetic.
          </p>
        </div>
        <p role="status" className="text-ink-muted text-sm tabular-nums">
          {data
            ? isFiltered
              ? `${formatInteger(data.totalRows)} of ${formatInteger(data.totalUnfiltered)} orders`
              : `${formatInteger(data.totalRows)} orders`
            : isPending
              ? 'Loading orders…'
              : ''}
        </p>
      </div>

      {ignoredNotice.length > 0 && (
        <div
          role="status"
          className="border-warning/30 flex items-start justify-between gap-4 rounded-md border bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <p>
            Some parts of the link were invalid and have been ignored:{' '}
            {[...new Set(ignoredNotice.map((issue) => issue.param))].join(', ')}.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="text-amber-900 hover:bg-amber-100"
            onClick={() => {
              setIgnoredNotice([]);
            }}
          >
            Dismiss
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={query.search} onSearch={onSearch} />
          <AddFilterButton
            filters={query.filters}
            onFiltersChange={onFiltersChange}
            addFilterRef={addFilterRef}
          />
          <div className="ml-auto">
            <DisplaySettings
              layout={columnLayout}
              onLayoutChange={updateColumnLayout}
              density={density}
              onDensityChange={(next) => {
                updateDensity(() => next);
              }}
            />
          </div>
        </div>
        <FilterChips
          filters={query.filters}
          onFiltersChange={onFiltersChange}
          addFilterRef={addFilterRef}
        />
      </div>

      {error && !data ? (
        <ErrorPanel
          error={error}
          isRetrying={isFetching}
          onRetry={() => {
            void refetch();
          }}
        />
      ) : showEmpty ? (
        <EmptyPanel onReset={resetSearchAndFilters} />
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="border-danger/30 bg-danger-soft text-danger flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-2 text-sm"
            >
              <span>{describeError(error).title}. Showing the previous results.</span>
              <Button
                size="sm"
                onClick={() => {
                  void refetch();
                }}
              >
                Try again
              </Button>
            </div>
          )}
          <p id={gridHintId} className="text-ink-subtle hidden text-xs sm:block">
            Press / to search. Click a column header to sort; Shift + click sorts by up to three
            columns. Use the arrow keys to move between cells, and Alt + ← / → on a header to resize
            its column.
          </p>
          <OrdersTable
            rows={data?.rows ?? NO_ROWS}
            sorting={sorting}
            onSortingChange={onSortingChange}
            totalRows={data?.totalRows ?? 0}
            firstRowOffset={(data?.pageIndex ?? 0) * (data?.pageSize ?? query.pageSize)}
            isLoading={isPending}
            isRefreshing={isPlaceholderData && isFetching}
            scrollResetKey={JSON.stringify(query)}
            describedBy={gridHintId}
            columnLayout={columnLayout}
            rowHeight={ROW_HEIGHTS[density]}
            onColumnWidthChange={(field, width) => {
              updateColumnLayout((current) => setWidth(current, field, width));
            }}
          />
          {data && (
            <Pagination
              pageIndex={data.pageIndex}
              pageCount={data.pageCount}
              pageSize={query.pageSize}
              totalRows={data.totalRows}
              onPageChange={(pageIndex) => {
                setQuery((current) => ({ ...current, pageIndex }));
              }}
              onPageSizeChange={(pageSize) => {
                setQuery((current) => ({
                  ...current,
                  pageSize,
                  // Keep the first visible row on screen.
                  pageIndex: Math.floor((current.pageIndex * current.pageSize) / pageSize),
                }));
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
