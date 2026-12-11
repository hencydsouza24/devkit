import type { StateStorage } from "zustand/middleware";

const memoryStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/**
 * Wraps `storage` so quota or privacy-mode exceptions never crash state updates.
 * Falls back to a no-op store in Node unit tests where `localStorage` is absent.
 */
export function wrapSafeStorage(storage: StateStorage | undefined): StateStorage {
  if (!storage) return memoryStorage;
  return {
    getItem(name) {
      try {
        return storage.getItem(name);
      } catch {
        return null;
      }
    },
    setItem(name, value) {
      try {
        storage.setItem(name, value);
      } catch {
        // QuotaExceededError or disabled storage: keep running in memory.
      }
    },
    removeItem(name) {
      try {
        storage.removeItem(name);
      } catch {
        // Ignore storage removal errors.
      }
    },
  };
}

/** Returns `localStorage` in browser/Tauri contexts and a no-op fallback in Node unit tests. */
export function createSafeStorage(): StateStorage {
  try {
    return wrapSafeStorage(typeof localStorage !== "undefined" ? localStorage : undefined);
  } catch {
    return memoryStorage;
  }
}
