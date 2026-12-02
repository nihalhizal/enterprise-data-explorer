import type { Order } from '@shared/orders';
import { MAX_SORT_KEYS } from '@shared/query';
import { useTable, type SortingState, type Updater } from '@tanstack/react-table';
import { useEffect, useRef } from 'react';
import { ArrowDownIcon, ArrowUpIcon, SortableIcon } from '@client/components/ui/icons';
import { cn } from '@client/lib/cn';
import { ORDER_COLUMNS, orderColumns, orderTableFeatures } from './columns';

const SKELETON_ROWS = 12;

const hasShiftKey = (event: unknown): boolean =>
  typeof event === 'object' && event !== null && 'shiftKey' in event && event.shiftKey === true;

export interface OrdersTableProps {
  rows: Order[];
  sorting: SortingState;
  onSortingChange: (updater: Updater<SortingState>) => void;
  /** Total rows matching the query (all pages). */
  totalRows: number;
  /** Position of the first row on this page within all matching rows. */
  firstRowOffset: number;
  /** No data yet: render placeholders. */
  isLoading: boolean;
  /** Showing previous data while new data loads. */
  isRefreshing: boolean;
  /** Changes whenever a new result set should start at the top. */
  scrollResetKey: string;
}

export function OrdersTable({
  rows,
  sorting,
  onSortingChange,
  totalRows,
  firstRowOffset,
  isLoading,
  isRefreshing,
  scrollResetKey,
}: OrdersTableProps) {
  const table = useTable({
    features: orderTableFeatures,
    columns: orderColumns,
    data: rows,
    getRowId: (row) => row.id,
    state: { sorting },
    onSortingChange,
    manualSorting: true,
    enableMultiSort: true,
    maxMultiSortColCount: MAX_SORT_KEYS,
    // Receives React's synthetic event, so check the property rather than the class.
    isMultiSortEvent: hasShiftKey,
    // Predictable cycle for every column type: ascending → descending → off.
    sortDescFirst: false,
    enableSortingRemoval: true,
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [scrollResetKey]);

  const columns = table.getVisibleLeafColumns();
  const gridTemplateColumns = columns.map((column) => `${column.getSize()}px`).join(' ');
  const totalWidth = columns.reduce((sum, column) => sum + column.getSize(), 0);

  return (
    <div className="border-border bg-surface relative overflow-hidden rounded-lg border">
      {isRefreshing && (
        <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden" aria-hidden="true">
          <div className="bg-accent h-full w-1/3 animate-[progress_1s_ease-in-out_infinite]" />
        </div>
      )}
      <div
        ref={scrollRef}
        role="table"
        aria-label="Orders"
        aria-rowcount={isLoading ? -1 : totalRows + 1}
        aria-busy={isLoading || isRefreshing}
        // Keyboard users must be able to scroll this region (axe: scrollable-region-focusable).
        // Replaced by grid cell focus management when keyboard navigation lands.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="max-h-[calc(100dvh-17rem)] min-h-72 overflow-auto overscroll-contain text-sm"
      >
        <div
          role="rowgroup"
          className="bg-surface-muted sticky top-0 z-10"
          style={{ width: totalWidth }}
        >
          {table.getHeaderGroups().map((group) => (
            <div
              key={group.id}
              role="row"
              aria-rowindex={1}
              className="border-border grid border-b"
              style={{ gridTemplateColumns }}
            >
              {group.headers.map((header) => {
                const column = header.column;
                const config = ORDER_COLUMNS[column.id as keyof typeof ORDER_COLUMNS];
                const direction = column.getIsSorted();
                const sortIndex = column.getSortIndex();
                const isMultiSorted = sorting.length > 1 && sortIndex >= 0;
                return (
                  <div
                    key={header.id}
                    role="columnheader"
                    // ARIA allows aria-sort on one header only: the primary sort column.
                    aria-sort={
                      sortIndex === 0
                        ? direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    className="min-w-0"
                  >
                    <button
                      type="button"
                      onClick={column.getToggleSortingHandler()}
                      className={cn(
                        'text-ink-muted hover:text-ink flex h-10 w-full items-center gap-1.5 px-3 text-xs font-semibold tracking-wide uppercase',
                        config.align === 'end' && 'flex-row-reverse text-right',
                        direction && 'text-ink',
                      )}
                    >
                      <span className="truncate">{config.label}</span>
                      <span className="flex shrink-0 items-center" aria-hidden="true">
                        {direction === 'asc' ? (
                          <ArrowUpIcon className="text-accent" />
                        ) : direction === 'desc' ? (
                          <ArrowDownIcon className="text-accent" />
                        ) : (
                          <SortableIcon className="opacity-40" />
                        )}
                        {isMultiSorted && (
                          <span className="text-accent ml-0.5 text-[0.6875rem] tabular-nums">
                            {sortIndex + 1}
                          </span>
                        )}
                      </span>
                      {direction && (
                        <span className="sr-only">
                          {`, sorted ${direction === 'asc' ? 'ascending' : 'descending'}${
                            isMultiSorted ? `, sort priority ${sortIndex + 1}` : ''
                          }`}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div
          role="rowgroup"
          className={cn('transition-opacity', isRefreshing && 'opacity-60')}
          style={{ width: totalWidth }}
        >
          {isLoading
            ? Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <div
                  key={index}
                  aria-hidden="true"
                  className="border-border grid h-10 items-center border-b"
                  style={{ gridTemplateColumns }}
                >
                  {columns.map((column) => (
                    <div key={column.id} className="px-3">
                      <div className="bg-surface-muted h-3 animate-pulse rounded" />
                    </div>
                  ))}
                </div>
              ))
            : table.getRowModel().rows.map((row, index) => (
                <div
                  key={row.id}
                  role="row"
                  aria-rowindex={firstRowOffset + index + 2}
                  className="border-border hover:bg-accent-soft/40 grid h-10 items-center border-b last:border-b-0"
                  style={{ gridTemplateColumns }}
                >
                  {row.getVisibleCells().map((cell) => {
                    const config = ORDER_COLUMNS[cell.column.id as keyof typeof ORDER_COLUMNS];
                    return (
                      <div
                        key={cell.id}
                        role="cell"
                        className={cn(
                          'text-ink truncate px-3',
                          config.align === 'end' && 'text-right tabular-nums',
                        )}
                      >
                        <table.FlexRender cell={cell} />
                      </div>
                    );
                  })}
                </div>
              ))}
        </div>
      </div>
    </div>
  );
}
