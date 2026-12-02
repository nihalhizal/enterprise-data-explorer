import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_COLUMN_LAYOUT, setHidden, setPinned } from './columnLayout';
import { COLUMN_LAYOUT_STORAGE_KEY, useColumnLayout } from './useColumnLayout';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useColumnLayout', () => {
  it('saves changes, and removes the entry again for the default layout', () => {
    const { result } = renderHook(() => useColumnLayout());
    expect(result.current[0]).toBe(DEFAULT_COLUMN_LAYOUT);

    act(() => {
      result.current[1]((layout) => setPinned(layout, 'customer', true));
    });
    expect(result.current[0].pinned).toEqual(['customer']);
    expect(JSON.parse(localStorage.getItem(COLUMN_LAYOUT_STORAGE_KEY) ?? '')).toMatchObject({
      version: 1,
      pinned: ['customer'],
    });

    act(() => {
      result.current[1](() => DEFAULT_COLUMN_LAYOUT);
    });
    expect(localStorage.getItem(COLUMN_LAYOUT_STORAGE_KEY)).toBeNull();
  });

  it('follows changes made in another tab', () => {
    const { result } = renderHook(() => useColumnLayout());
    act(() => {
      localStorage.setItem(
        COLUMN_LAYOUT_STORAGE_KEY,
        JSON.stringify({ version: 1, ...setHidden(DEFAULT_COLUMN_LAYOUT, 'amount', true) }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: COLUMN_LAYOUT_STORAGE_KEY }));
    });
    expect(result.current[0].hidden).toEqual(['amount']);
  });

  // Last: once storage fails, the store keeps using memory for this module instance.
  it('keeps working in memory when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const { result } = renderHook(() => useColumnLayout());
    act(() => {
      result.current[1]((layout) => setHidden(layout, 'status', true));
    });
    expect(result.current[0].hidden).toEqual(['status']);
  });
});
