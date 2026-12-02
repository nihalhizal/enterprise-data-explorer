import type { Order, OrderField } from '@shared/orders';
import { MAX_SORT_KEYS } from '@shared/query';
import { useTable, type SortingState, type Updater } from '@tanstack/react-table';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { ArrowDownIcon, ArrowUpIcon, SortableIcon } from '@client/components/ui/icons';
import { cn } from '@client/lib/cn';
import { ORDER_COLUMNS, orderColumns, orderTableFeatures } from './columns';
import { ColumnResizeHandle } from './columnSettings/ColumnResizeHandle';
import {
  clampWidth,
  COLUMN_WIDTH_STEP,
  isPinned,
  type ColumnLayout,
} from './columnSettings/columnLayout';
import { useGridNavigation } from './useGridNavigation';

const HEADER_HEIGHT = 40;
const OVERSCAN_ROWS = 8;
const SKELETON_ROWS = 12;
/** Pinning is suspended when pinned columns would cover more than this share of the grid. */
const MAX_PINNED_SHARE = 0.6;

const hasShiftKey = (event: unknown): boolean =>
  typeof event === 'object' && event !== null && 'shiftKey' in event && event.shiftKey === true;

type ColumnId = keyof typeof ORDER_COLUMNS;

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
  /** Id of an element that explains how to use the grid. */
  describedBy?: string;
  columnLayout: ColumnLayout;
  /** `null` restores the column's default width. */
  onColumnWidthChange: (field: OrderField, width: number | null) => void;
  /** Row height in pixels (from the density setting). */
  rowHeight: number;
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
  describedBy,
  columnLayout,
  onColumnWidthChange,
  rowHeight,
}: OrdersTableProps) {
  // While dragging a resize handle the width lives here; it is saved on release.
  const [dragWidth, setDragWidth] = useState<{ field: OrderField; width: number } | null>(null);
  const columnVisibility = useMemo(
    () => Object.fromEntries(columnLayout.hidden.map((field) => [field, false])),
    [columnLayout.hidden],
  );
  const columnSizing = useMemo(
    () =>
      dragWidth
        ? { ...columnLayout.widths, [dragWidth.field]: dragWidth.width }
        : columnLayout.widths,
    [columnLayout.widths, dragWidth],
  );

  const table = useTable({
    features: orderTableFeatures,
    columns: orderColumns,
    data: rows,
    getRowId: (row) => row.id,
    state: {
      sorting,
      columnOrder: columnLayout.order,
      columnVisibility,
      columnSizing,
    },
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

  const gridRef = useRef<HTMLDivElement>(null);
  const tableRows = table.getRowModel().rows;
  const columns = table.getVisibleLeafColumns();
  const gridTemplateColumns = columns.map((column) => `${column.getSize()}px`).join(' ');
  const totalWidth = columns.reduce((sum, column) => sum + column.getSize(), 0);

  // Pinned columns are always first, so their sticky offsets are running sums.
  const [gridWidth, setGridWidth] = useState(0);
  const pinnedOffsets = new Map<string, number>();
  let pinnedWidth = 0;
  for (const column of columns) {
    if (!isPinned(columnLayout, column.id as OrderField)) break;
    pinnedOffsets.set(column.id, pinnedWidth);
    pinnedWidth += column.getSize();
  }
  // On a narrow screen, pinned columns could leave no room to scroll the rest.
  const stickyEnabled = pinnedWidth > 0 && pinnedWidth <= gridWidth * MAX_PINNED_SHARE;
  const lastPinnedId = stickyEnabled ? columns[pinnedOffsets.size - 1]?.id : undefined;
  const stickyStyle = (columnId: string): CSSProperties | undefined => {
    const left = stickyEnabled ? pinnedOffsets.get(columnId) : undefined;
    return left === undefined ? undefined : { position: 'sticky', left };
  };
  const stickyClass = (columnId: string) =>
    stickyEnabled &&
    pinnedOffsets.has(columnId) &&
    cn(
      'z-[1] bg-inherit',
      columnId === lastPinnedId && 'shadow-[inset_-1px_0_0_var(--color-border-strong)]',
    );

  const [resizeAnnouncement, setResizeAnnouncement] = useState('');
  const resizeFromKeyboard = (event: KeyboardEvent, field: OrderField, size: number) => {
    if (!event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const width = clampWidth(size + (event.key === 'ArrowRight' ? 1 : -1) * COLUMN_WIDTH_STEP);
    onColumnWidthChange(field, width);
    setResizeAnnouncement(`${ORDER_COLUMNS[field].label} column width ${width} pixels`);
  };

  // Rows that fit on screen, used for Page Up / Page Down.
  const [pageStep, setPageStep] = useState(10);
  const bounds = { rowCount: isLoading ? 0 : tableRows.length, colCount: columns.length, pageStep };

  const scrollRowIntoViewRef = useRef<((rowIndex: number) => void) | null>(null);
  const navigation = useGridNavigation({
    gridRef,
    bounds,
    scrollRowIntoViewRef,
    stickyStartWidth: stickyEnabled ? pinnedWidth : 0,
  });
  const activeDataRow = navigation.activeCell.row - 1;

  // A new extractor whenever the active row changes: the virtualizer caches its
  // range by this function's identity.
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      // Keep the focused row mounted even when scrolled away, so focus is never lost.
      if (activeDataRow >= 0 && activeDataRow < range.count && !indexes.includes(activeDataRow)) {
        indexes.push(activeDataRow);
        indexes.sort((a, b) => a - b);
      }
      return indexes;
    },
    [activeDataRow],
  );

  // The project does not use React Compiler, so its memoization warning does not apply.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: isLoading ? 0 : tableRows.length,
    getScrollElement: () => gridRef.current,
    estimateSize: () => rowHeight,
    getItemKey: (index) => tableRows[index]?.id ?? index,
    overscan: OVERSCAN_ROWS,
    // Rows start below the sticky header, which also covers the top of the viewport.
    scrollMargin: HEADER_HEIGHT,
    scrollPaddingStart: HEADER_HEIGHT,
    rangeExtractor,
    useFlushSync: false,
  });

  useLayoutEffect(() => {
    scrollRowIntoViewRef.current = (rowIndex) => {
      virtualizer.scrollToIndex(rowIndex, { align: 'auto' });
    };
  }, [virtualizer]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.scrollTop = 0;
  }, [scrollResetKey]);

  // A new density changes every row's size: drop the cached measurements.
  useLayoutEffect(() => {
    virtualizer.measure();
  }, [virtualizer, rowHeight]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const update = () => {
      setGridWidth(grid.clientWidth);
      setPageStep(Math.max(1, Math.floor((grid.clientHeight - HEADER_HEIGHT) / rowHeight) - 1));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(grid);
    return () => {
      observer.disconnect();
    };
  }, [rowHeight]);

  return (
    <div className="border-border bg-surface relative flex flex-col overflow-hidden rounded-lg border lg:min-h-0 lg:flex-1">
      {isRefreshing && (
        <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden" aria-hidden="true">
          <div className="bg-accent h-full w-1/3 animate-[progress_1s_ease-in-out_infinite]" />
        </div>
      )}
      <div aria-live="polite" className="sr-only">
        {resizeAnnouncement}
      </div>
      {/* ARIA grid pattern: focus moves between cells (roving tabindex), not onto the grid. */}
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}
      <div
        ref={gridRef}
        role="grid"
        aria-label="Orders"
        aria-describedby={describedBy}
        aria-readonly="true"
        aria-rowcount={isLoading ? -1 : totalRows + 1}
        aria-colcount={columns.length}
        aria-busy={isLoading || isRefreshing}
        onKeyDown={navigation.onKeyDown}
        onFocus={navigation.onFocus}
        className={cn(
          // Small screens scroll the page, so the grid gets a fixed share of it; large
          // screens give the grid whatever height the page leaves (see AppShell).
          'h-[65dvh] min-h-80 overflow-auto overscroll-contain lg:h-auto lg:min-h-64 lg:flex-1',
          rowHeight < 40 ? 'text-[0.8125rem]' : 'text-sm',
        )}
      >
        <div
          role="rowgroup"
          className="bg-surface-muted sticky top-0 z-10"
          style={{ width: totalWidth, height: HEADER_HEIGHT }}
        >
          {table.getHeaderGroups().map((group) => (
            <div
              key={group.id}
              role="row"
              aria-rowindex={1}
              className="border-border grid h-full border-b"
              style={{ gridTemplateColumns }}
            >
              {group.headers.map((header, colIndex) => {
                const column = header.column;
                const field = column.id as ColumnId;
                const config = ORDER_COLUMNS[field];
                const size = column.getSize();
                const direction = column.getIsSorted();
                const sortIndex = column.getSortIndex();
                const isMultiSorted = sorting.length > 1 && sortIndex >= 0;
                return (
                  <div
                    key={header.id}
                    role="columnheader"
                    aria-colindex={colIndex + 1}
                    // ARIA allows aria-sort on one header only: the primary sort column.
                    aria-sort={
                      sortIndex === 0
                        ? direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    className={cn('relative min-w-0', stickyClass(column.id))}
                    style={stickyStyle(column.id)}
                  >
                    <button
                      type="button"
                      data-row={0}
                      data-col={colIndex}
                      tabIndex={navigation.tabIndexFor(0, colIndex)}
                      onClick={column.getToggleSortingHandler()}
                      onKeyDown={(event) => {
                        resizeFromKeyboard(event, field, size);
                      }}
                      className={cn(
                        'text-ink-muted hover:text-ink flex h-full w-full items-center gap-1.5 px-3 text-xs font-semibold tracking-wide uppercase focus-visible:-outline-offset-2',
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
                    <ColumnResizeHandle
                      width={size}
                      onResize={(width) => {
                        setDragWidth({ field, width });
                      }}
                      onResizeEnd={(width) => {
                        setDragWidth(null);
                        onColumnWidthChange(field, width);
                      }}
                      onReset={() => {
                        onColumnWidthChange(field, null);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {isLoading ? (
          <div role="rowgroup" aria-hidden="true" style={{ width: totalWidth }}>
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <div
                key={index}
                className="border-border bg-surface grid items-center border-b"
                style={{ gridTemplateColumns, height: rowHeight }}
              >
                {columns.map((column) => (
                  <div
                    key={column.id}
                    className={cn('flex h-full items-center px-3', stickyClass(column.id))}
                    style={stickyStyle(column.id)}
                  >
                    <div className="bg-surface-muted h-3 animate-pulse rounded" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div
            role="rowgroup"
            className={cn('relative transition-opacity', isRefreshing && 'opacity-60')}
            style={{ width: totalWidth, height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const row = tableRows[item.index];
              if (!row) return null;
              const gridRow = item.index + 1;
              return (
                <div
                  key={row.id}
                  role="row"
                  aria-rowindex={firstRowOffset + item.index + 2}
                  className="border-border bg-surface hover:bg-row-hover absolute top-0 left-0 grid items-center border-b"
                  style={{
                    gridTemplateColumns,
                    width: totalWidth,
                    height: rowHeight,
                    transform: `translateY(${item.start - HEADER_HEIGHT}px)`,
                  }}
                >
                  {row.getVisibleCells().map((cell, colIndex) => {
                    const config = ORDER_COLUMNS[cell.column.id as ColumnId];
                    return (
                      <div
                        key={cell.id}
                        role="gridcell"
                        aria-colindex={colIndex + 1}
                        data-row={gridRow}
                        data-col={colIndex}
                        tabIndex={navigation.tabIndexFor(gridRow, colIndex)}
                        className={cn(
                          'text-ink flex h-full min-w-0 items-center px-3 focus-visible:-outline-offset-2',
                          config.align === 'end' && 'justify-end tabular-nums',
                          stickyClass(cell.column.id),
                        )}
                        style={stickyStyle(cell.column.id)}
                      >
                        <span className="truncate">
                          <table.FlexRender cell={cell} />
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
