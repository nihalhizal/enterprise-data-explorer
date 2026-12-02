import { useCallback, useSyncExternalStore } from 'react';
import {
  DEFAULT_COLUMN_LAYOUT,
  isDefaultLayout,
  parseStoredLayout,
  serializeLayout,
  type ColumnLayout,
} from './columnLayout';

export const COLUMN_LAYOUT_STORAGE_KEY = 'enterprise-data-explorer:orders:columns';

/*
 * A tiny external store over localStorage. useSyncExternalStore keeps every
 * component (and, via the `storage` event, every open tab) in sync. When
 * storage is unavailable (private mode, quota, disabled), changes still apply
 * for the rest of the visit, kept in memory.
 */
const listeners = new Set<() => void>();
let memoryRaw: string | null = null;
let storageFailed = false;
let cache: { raw: string | null; layout: ColumnLayout } = {
  raw: null,
  layout: DEFAULT_COLUMN_LAYOUT,
};

function readRaw(): string | null {
  if (storageFailed) return memoryRaw;
  try {
    return window.localStorage.getItem(COLUMN_LAYOUT_STORAGE_KEY);
  } catch {
    storageFailed = true;
    return memoryRaw;
  }
}

function writeRaw(raw: string | null) {
  memoryRaw = raw;
  if (storageFailed) return;
  try {
    if (raw === null) window.localStorage.removeItem(COLUMN_LAYOUT_STORAGE_KEY);
    else window.localStorage.setItem(COLUMN_LAYOUT_STORAGE_KEY, raw);
  } catch {
    storageFailed = true;
  }
}

function getSnapshot(): ColumnLayout {
  const raw = readRaw();
  // Same string, same object: useSyncExternalStore needs a stable snapshot.
  if (raw !== cache.raw) cache = { raw, layout: parseStoredLayout(raw) };
  return cache.layout;
}

const getServerSnapshot = () => DEFAULT_COLUMN_LAYOUT;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COLUMN_LAYOUT_STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export type LayoutUpdate = (current: ColumnLayout) => ColumnLayout;

export function useColumnLayout(): [ColumnLayout, (update: LayoutUpdate) => void] {
  const layout = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const update = useCallback((change: LayoutUpdate) => {
    const next = change(getSnapshot());
    // The default layout is not stored, so future default changes reach the user.
    writeRaw(isDefaultLayout(next) ? null : serializeLayout(next));
    for (const listener of listeners) listener();
  }, []);
  return [layout, update];
}
