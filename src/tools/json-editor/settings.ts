import { createStore, type StoreApi } from "zustand/vanilla";
import type { WorkspaceStateRepository } from "@/lib/storage/workspace-state";
import type { SaveFormat } from "@/tools/json-editor/actions";

export const SAVE_FORMAT_KEY = "json.saveFormat";

const SAVE_FORMATS: readonly SaveFormat[] = ["keep", "formatted", "compact"];

export function parseSaveFormat(raw: string | null): SaveFormat {
  return SAVE_FORMATS.find((format) => format === raw) ?? "keep";
}

export interface SettingsState {
  saveFormat: SaveFormat;
  setSaveFormat(format: SaveFormat): void;
}

export type SettingsStore = StoreApi<SettingsState>;

/** The value changes immediately; persisting it is best effort and reported through `onError`. */
export async function createSettingsStore(
  workspaceState: WorkspaceStateRepository,
  onError?: (error: unknown) => void,
): Promise<SettingsStore> {
  const stored = await workspaceState.get(SAVE_FORMAT_KEY).catch(() => null);
  return createStore<SettingsState>()((set) => ({
    saveFormat: parseSaveFormat(stored),
    setSaveFormat(format) {
      set({ saveFormat: format });
      workspaceState.set(SAVE_FORMAT_KEY, format).catch((error: unknown) => onError?.(error));
    },
  }));
}
