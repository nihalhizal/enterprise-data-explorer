import { useCallback, useSyncExternalStore } from 'react';

export interface PersistentStoreOptions<T> {
  key: string;
  /** Turns the stored string (or `null` when nothing is stored) into a value. Must not throw. */
  parse: (raw: string | null) => T;
  /** Returns `null` to remove the entry, e.g. for the default value. */
  serialize: (value: T) => string | null;
}

export type StoreUpdate<T> = (current: T) => T;

/**
 * A user preference kept in localStorage and exposed as a React hook.
 * useSyncExternalStore keeps every component, and via the `storage` event
 * every open tab, in sync. When storage is unavailable (private mode, quota,
 * disabled), changes still apply for the rest of the visit, kept in memory.
 */
export function createPersistentStore<T>({ key, parse, serialize }: PersistentStoreOptions<T>) {
  const listeners = new Set<() => void>();
  let memoryRaw: string | null = null;
  let storageFailed = false;
  const initial = parse(null);
  let cache: { raw: string | null; value: T } = { raw: null, value: initial };

  function readRaw(): string | null {
    if (storageFailed) return memoryRaw;
    try {
      return window.localStorage.getItem(key);
    } catch {
      storageFailed = true;
      return memoryRaw;
    }
  }

  function writeRaw(raw: string | null) {
    memoryRaw = raw;
    if (storageFailed) return;
    try {
      if (raw === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, raw);
    } catch {
      storageFailed = true;
    }
  }

  function getSnapshot(): T {
    const raw = readRaw();
    // Same string, same object: useSyncExternalStore needs a stable snapshot.
    if (raw !== cache.raw) cache = { raw, value: parse(raw) };
    return cache.value;
  }

  const getServerSnapshot = () => initial;

  function subscribe(onChange: () => void) {
    listeners.add(onChange);
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) onChange();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener('storage', onStorage);
    };
  }

  function update(change: StoreUpdate<T>) {
    writeRaw(serialize(change(getSnapshot())));
    for (const listener of listeners) listener();
  }

  return function usePersistentStore(): [T, (change: StoreUpdate<T>) => void] {
    const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    return [value, useCallback(update, [])];
  };
}
