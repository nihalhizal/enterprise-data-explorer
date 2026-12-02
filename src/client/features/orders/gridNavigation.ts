/**
 * Pure keyboard-navigation rules for the ARIA grid pattern
 * (https://www.w3.org/WAI/ARIA/apg/patterns/grid/).
 *
 * Row 0 is the header row; rows 1…rowCount are data rows on the current page.
 */
export interface CellPosition {
  row: number;
  col: number;
}

export interface GridBounds {
  /** Number of data rows (the header row is extra). */
  rowCount: number;
  colCount: number;
  /** Rows moved by Page Up / Page Down: about one screenful. */
  pageStep: number;
}

export interface NavigationKey {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Keeps a position inside the grid, e.g. after the data shrank. */
export function clampCell(cell: CellPosition, { rowCount, colCount }: GridBounds): CellPosition {
  return {
    row: clamp(cell.row, 0, rowCount),
    col: clamp(cell.col, 0, Math.max(colCount - 1, 0)),
  };
}

/**
 * Returns the cell that should receive focus after `key`, or `undefined` when
 * the key is not a grid navigation key (so the browser keeps its default).
 */
export function nextCell(
  current: CellPosition,
  { key, ctrlKey = false, metaKey = false }: NavigationKey,
  bounds: GridBounds,
): CellPosition | undefined {
  const { rowCount, colCount, pageStep } = bounds;
  const lastRow = rowCount;
  const lastCol = Math.max(colCount - 1, 0);
  const jumpToEdge = ctrlKey || metaKey;
  const { row, col } = clampCell(current, bounds);

  switch (key) {
    case 'ArrowUp':
      return { row: Math.max(row - 1, 0), col };
    case 'ArrowDown':
      return { row: Math.min(row + 1, lastRow), col };
    case 'ArrowLeft':
      return { row, col: Math.max(col - 1, 0) };
    case 'ArrowRight':
      return { row, col: Math.min(col + 1, lastCol) };
    case 'Home':
      return jumpToEdge ? { row: 0, col: 0 } : { row, col: 0 };
    case 'End':
      return jumpToEdge ? { row: lastRow, col: lastCol } : { row, col: lastCol };
    case 'PageUp':
      // Stay on data rows; the header is reached with ArrowUp or Ctrl+Home.
      return { row: row === 0 ? 0 : Math.max(row - pageStep, 1), col };
    case 'PageDown':
      return { row: Math.min(Math.max(row, 0) + pageStep, lastRow), col };
    default:
      return undefined;
  }
}
