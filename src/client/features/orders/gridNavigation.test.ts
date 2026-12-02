import { describe, expect, it } from 'vitest';
import { clampCell, nextCell, type GridBounds } from './gridNavigation';

const bounds: GridBounds = { rowCount: 50, colCount: 13, pageStep: 10 };
const move = (
  row: number,
  col: number,
  key: string,
  mods: { ctrlKey?: boolean; metaKey?: boolean } = {},
) => nextCell({ row, col }, { key, ...mods }, bounds);

describe('nextCell', () => {
  it('moves one cell with the arrow keys', () => {
    expect(move(5, 5, 'ArrowUp')).toEqual({ row: 4, col: 5 });
    expect(move(5, 5, 'ArrowDown')).toEqual({ row: 6, col: 5 });
    expect(move(5, 5, 'ArrowLeft')).toEqual({ row: 5, col: 4 });
    expect(move(5, 5, 'ArrowRight')).toEqual({ row: 5, col: 6 });
  });

  it('stops at the edges instead of wrapping', () => {
    expect(move(0, 0, 'ArrowUp')).toEqual({ row: 0, col: 0 });
    expect(move(0, 0, 'ArrowLeft')).toEqual({ row: 0, col: 0 });
    expect(move(50, 12, 'ArrowDown')).toEqual({ row: 50, col: 12 });
    expect(move(50, 12, 'ArrowRight')).toEqual({ row: 50, col: 12 });
  });

  it('moves between the header row and the first data row', () => {
    expect(move(1, 3, 'ArrowUp')).toEqual({ row: 0, col: 3 });
    expect(move(0, 3, 'ArrowDown')).toEqual({ row: 1, col: 3 });
  });

  it('jumps within the row with Home/End and across the grid with Ctrl or Cmd', () => {
    expect(move(7, 6, 'Home')).toEqual({ row: 7, col: 0 });
    expect(move(7, 6, 'End')).toEqual({ row: 7, col: 12 });
    expect(move(7, 6, 'Home', { ctrlKey: true })).toEqual({ row: 0, col: 0 });
    expect(move(7, 6, 'End', { metaKey: true })).toEqual({ row: 50, col: 12 });
  });

  it('moves a screenful with Page Up/Down without leaving the data rows', () => {
    expect(move(1, 2, 'PageDown')).toEqual({ row: 11, col: 2 });
    expect(move(45, 2, 'PageDown')).toEqual({ row: 50, col: 2 });
    expect(move(25, 2, 'PageUp')).toEqual({ row: 15, col: 2 });
    expect(move(5, 2, 'PageUp')).toEqual({ row: 1, col: 2 });
    expect(move(0, 2, 'PageDown')).toEqual({ row: 10, col: 2 });
    expect(move(0, 2, 'PageUp')).toEqual({ row: 0, col: 2 });
  });

  it('ignores keys that are not navigation keys', () => {
    expect(move(3, 3, 'Enter')).toBeUndefined();
    expect(move(3, 3, 'a')).toBeUndefined();
    expect(move(3, 3, 'Tab')).toBeUndefined();
  });

  it('only allows the header row when there is no data', () => {
    const empty: GridBounds = { rowCount: 0, colCount: 13, pageStep: 10 };
    expect(nextCell({ row: 0, col: 0 }, { key: 'ArrowDown' }, empty)).toEqual({ row: 0, col: 0 });
    expect(nextCell({ row: 0, col: 0 }, { key: 'PageDown' }, empty)).toEqual({ row: 0, col: 0 });
  });
});

describe('clampCell', () => {
  it('pulls a stale position back into the grid', () => {
    expect(clampCell({ row: 900, col: 20 }, bounds)).toEqual({ row: 50, col: 12 });
    expect(clampCell({ row: -1, col: -1 }, bounds)).toEqual({ row: 0, col: 0 });
  });
});
