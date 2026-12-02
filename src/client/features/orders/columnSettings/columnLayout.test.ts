import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMN_ORDER } from '../columns';
import {
  canHide,
  canMove,
  columnWidth,
  DEFAULT_COLUMN_LAYOUT,
  isDefaultLayout,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  moveColumn,
  normalizeLayout,
  parseStoredLayout,
  serializeLayout,
  setHidden,
  setPinned,
  setWidth,
  visibleColumns,
} from './columnLayout';

describe('normalizeLayout', () => {
  it('starts from the default column order with nothing hidden or pinned', () => {
    expect(DEFAULT_COLUMN_LAYOUT).toEqual({
      order: DEFAULT_COLUMN_ORDER,
      hidden: [],
      pinned: [],
      widths: {},
    });
  });

  it('drops unknown and duplicate columns and appends missing ones', () => {
    const layout = normalizeLayout({
      order: ['amount', 'bogus', 'amount', 'id'],
      hidden: ['bogus'],
      pinned: [],
      widths: { bogus: 100 },
    });
    expect(layout.order.slice(0, 2)).toEqual(['amount', 'id']);
    expect([...layout.order].sort()).toEqual([...DEFAULT_COLUMN_ORDER].sort());
    expect(layout.hidden).toEqual([]);
    expect(layout.widths).toEqual({});
  });

  it('adds newly pinned columns to the end of the pinned group', () => {
    const layout = setPinned(setPinned(DEFAULT_COLUMN_LAYOUT, 'amount', true), 'customer', true);
    expect(layout.order.slice(0, 3)).toEqual(['amount', 'customer', 'id']);
  });

  it('moves pinned columns to the front, keeping their relative order', () => {
    const layout = normalizeLayout({
      ...DEFAULT_COLUMN_LAYOUT,
      pinned: ['salesRep', 'customer'],
    });
    expect(layout.order.slice(0, 3)).toEqual(['customer', 'salesRep', 'id']);
    expect(layout.pinned).toEqual(['customer', 'salesRep']);
  });

  it('never hides every column', () => {
    const layout = normalizeLayout({ ...DEFAULT_COLUMN_LAYOUT, hidden: [...DEFAULT_COLUMN_ORDER] });
    expect(layout.hidden).toEqual([]);
  });

  it('clamps widths and forgets widths equal to the default', () => {
    const layout = normalizeLayout({
      ...DEFAULT_COLUMN_LAYOUT,
      widths: { id: 1, customer: 10_000, amount: 132, quantity: 99.6, slaDays: Number.NaN },
    });
    expect(layout.widths).toEqual({
      id: MIN_COLUMN_WIDTH,
      customer: MAX_COLUMN_WIDTH,
      quantity: 100,
    });
  });
});

describe('layout changes', () => {
  it('moves columns within their group only', () => {
    const pinned = setPinned(DEFAULT_COLUMN_LAYOUT, 'id', true);
    expect(canMove(pinned, 'id', -1)).toBe(false);
    expect(canMove(pinned, 'id', 1)).toBe(false); // the next column is not pinned
    expect(canMove(pinned, 'customer', -1)).toBe(false);
    expect(canMove(pinned, 'salesRep', 1)).toBe(false);

    const moved = moveColumn(pinned, 'status', -1);
    expect(moved.order.slice(0, 3)).toEqual(['id', 'status', 'customer']);
    expect(moveColumn(pinned, 'id', 1)).toBe(pinned);
  });

  it('keeps at least one column visible', () => {
    let layout = DEFAULT_COLUMN_LAYOUT;
    for (const field of DEFAULT_COLUMN_ORDER.slice(1)) layout = setHidden(layout, field, true);
    expect(visibleColumns(layout)).toEqual(['id']);
    expect(canHide(layout, 'id')).toBe(false);
    expect(setHidden(layout, 'id', true)).toBe(layout);
    expect(visibleColumns(setHidden(layout, 'amount', false))).toEqual(['id', 'amount']);
  });

  it('unpins a column back into the unpinned group', () => {
    const layout = setPinned(setPinned(DEFAULT_COLUMN_LAYOUT, 'amount', true), 'amount', false);
    expect(layout.pinned).toEqual([]);
    expect(layout.order[0]).toBe('amount');
  });

  it('sets and resets widths', () => {
    const wide = setWidth(DEFAULT_COLUMN_LAYOUT, 'customer', 300);
    expect(columnWidth(wide, 'customer')).toBe(300);
    expect(isDefaultLayout(wide)).toBe(false);
    const reset = setWidth(wide, 'customer', null);
    expect(columnWidth(reset, 'customer')).toBe(230);
    expect(isDefaultLayout(reset)).toBe(true);
  });
});

describe('stored layouts', () => {
  it('round-trips through storage', () => {
    const layout = setWidth(setPinned(DEFAULT_COLUMN_LAYOUT, 'customer', true), 'amount', 200);
    expect(parseStoredLayout(serializeLayout(layout))).toEqual(layout);
  });

  it('falls back to the default for missing, corrupt or outdated data', () => {
    expect(parseStoredLayout(null)).toBe(DEFAULT_COLUMN_LAYOUT);
    expect(parseStoredLayout('{not json')).toBe(DEFAULT_COLUMN_LAYOUT);
    expect(parseStoredLayout('{"version":0,"order":[]}')).toBe(DEFAULT_COLUMN_LAYOUT);
    expect(
      parseStoredLayout('{"version":1,"order":"id","hidden":[],"pinned":[],"widths":{}}'),
    ).toBe(DEFAULT_COLUMN_LAYOUT);
  });
});
