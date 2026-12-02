import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { clampCell, nextCell, type CellPosition, type GridBounds } from './gridNavigation';

export interface GridNavigationOptions {
  gridRef: RefObject<HTMLElement | null>;
  bounds: GridBounds;
  /**
   * Brings a data row into view (virtualized rows may not be rendered yet).
   * Receives the zero-based data row index. A ref, because the virtualizer is
   * created after this hook: it needs the active row to keep it rendered.
   */
  scrollRowIntoViewRef: RefObject<((rowIndex: number) => void) | null>;
  /** Width of the pinned columns at the start edge, which cover scrolled cells. */
  stickyStartWidth?: number;
}

const cellSelector = ({ row, col }: CellPosition) => `[data-row="${row}"][data-col="${col}"]`;

/**
 * Roving-tabindex focus management for an ARIA grid: exactly one cell is in
 * the tab order, arrow keys move focus between cells, and Tab leaves the grid.
 */
export function useGridNavigation({
  gridRef,
  bounds,
  scrollRowIntoViewRef,
  stickyStartWidth = 0,
}: GridNavigationOptions) {
  const [storedCell, setStoredCell] = useState<CellPosition>({ row: 0, col: 0 });
  // Derived, so a shrinking page never leaves focus on a row that no longer exists.
  const activeCell = clampCell(storedCell, bounds);
  const focusPending = useRef(false);

  const { row: activeRow, col: activeCol } = activeCell;
  useLayoutEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    const grid = gridRef.current;
    if (!grid) return;
    if (activeRow > 0) scrollRowIntoViewRef.current?.(activeRow - 1);
    const target = grid.querySelector<HTMLElement>(
      cellSelector({ row: activeRow, col: activeCol }),
    );
    if (!target) return;
    scrollIntoViewHorizontally(grid, target, stickyStartWidth);
    // Vertical scrolling is handled above; the browser's own scrolling would
    // hide the row under the sticky header.
    target.focus({ preventScroll: true });
  }, [activeRow, activeCol, gridRef, scrollRowIntoViewRef, stickyStartWidth]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.altKey || event.shiftKey) return;
      const next = nextCell(activeCell, event, bounds);
      if (!next) return;
      event.preventDefault();
      focusPending.current = true;
      setStoredCell(next);
      // Same cell (e.g. ArrowUp on the first row): re-run focus so it stays visible.
      if (next.row === activeCell.row && next.col === activeCell.col) {
        const target = gridRef.current?.querySelector<HTMLElement>(cellSelector(next));
        target?.focus({ preventScroll: true });
        focusPending.current = false;
      }
    },
    [activeCell, bounds, gridRef],
  );

  /** Clicking or tabbing into a cell makes it the active one. */
  const onFocus = useCallback((event: FocusEvent<HTMLElement>) => {
    const cell = event.target.closest<HTMLElement>('[data-row][data-col]');
    if (!cell) return;
    const row = Number(cell.dataset['row']);
    const col = Number(cell.dataset['col']);
    setStoredCell((current) =>
      current.row === row && current.col === col ? current : { row, col },
    );
  }, []);

  const tabIndexFor = (row: number, col: number) =>
    row === activeCell.row && col === activeCell.col ? 0 : -1;

  return { activeCell, onKeyDown, onFocus, tabIndexFor };
}

function scrollIntoViewHorizontally(
  container: HTMLElement,
  target: HTMLElement,
  stickyStartWidth: number,
) {
  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  // Pinned cells never scroll; other cells must clear the pinned area to be seen.
  if (target.style.position === 'sticky') return;
  const visibleLeft = containerRect.left + stickyStartWidth;
  if (targetRect.left < visibleLeft) {
    container.scrollLeft -= visibleLeft - targetRect.left;
  } else if (targetRect.right > containerRect.right) {
    container.scrollLeft += targetRect.right - containerRect.right;
  }
}
