import { createStore, type StoreApi } from "zustand/vanilla";

export type SaveEvent = { type: "failed" | "saved"; id: string };

/** The ids whose latest save failed. Returns the same array when nothing changes. */
export function applySaveEvent(failing: readonly string[], event: SaveEvent): readonly string[] {
  const present = failing.includes(event.id);
  if (event.type === "failed") return present ? failing : [...failing, event.id];
  return present ? failing.filter((id) => id !== event.id) : failing;
}

export interface SaveHealthState {
  failing: readonly string[];
  record(event: SaveEvent): void;
}

export type SaveHealthStore = StoreApi<SaveHealthState>;

export function createSaveHealthStore(): SaveHealthStore {
  return createStore<SaveHealthState>()((set) => ({
    failing: [],
    record(event) {
      set((state) => {
        const failing = applySaveEvent(state.failing, event);
        return failing === state.failing ? state : { failing };
      });
    },
  }));
}
