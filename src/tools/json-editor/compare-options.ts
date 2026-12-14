import { createStore, type StoreApi } from "zustand/vanilla";
import type { WorkspaceStateRepository } from "@/lib/storage/workspace-state";
import type { Precision } from "@/lib/text-diff/text-diff";
import type { DiffLayout } from "@/ui/organisms/merge-view/text-diff-toolbar";

export const COMPARE_OPTIONS_KEY = "json.compareOptions";

const VERSION = 1;

export type CompareView = "data" | "text";

export interface CompareOptions {
  view: CompareView;
  layout: DiffLayout;
  precision: Precision;
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  hideUnchanged: boolean;
  wrap: boolean;
}

export const DEFAULT_COMPARE_OPTIONS: CompareOptions = {
  view: "data",
  layout: "split",
  precision: "word",
  ignoreWhitespace: false,
  ignoreCase: false,
  hideUnchanged: false,
  wrap: false,
};

export function serializeCompareOptions(options: CompareOptions): string {
  return JSON.stringify({ version: VERSION, ...options });
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Whatever is stored, the result is a full set of options: a field that does not fit falls back to its default. */
export function parseCompareOptions(raw: string | null): CompareOptions {
  const defaults = DEFAULT_COMPARE_OPTIONS;
  if (raw === null) return defaults;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return defaults;
  const stored = value as Record<string, unknown>;
  if (stored.version !== VERSION) return defaults;
  return {
    view: pick(stored.view, ["data", "text"], defaults.view),
    layout: pick(stored.layout, ["split", "unified"], defaults.layout),
    precision: pick(stored.precision, ["word", "char"], defaults.precision),
    ignoreWhitespace: flag(stored.ignoreWhitespace, defaults.ignoreWhitespace),
    ignoreCase: flag(stored.ignoreCase, defaults.ignoreCase),
    hideUnchanged: flag(stored.hideUnchanged, defaults.hideUnchanged),
    wrap: flag(stored.wrap, defaults.wrap),
  };
}

export interface CompareOptionsState {
  options: CompareOptions;
  update(patch: Partial<CompareOptions>): void;
}

export type CompareOptionsStore = StoreApi<CompareOptionsState>;

/** A change applies at once; persisting it is best effort and reported through `onError`. */
export async function createCompareOptionsStore(
  workspaceState: WorkspaceStateRepository,
  onError?: (error: unknown) => void,
): Promise<CompareOptionsStore> {
  const stored = await workspaceState.get(COMPARE_OPTIONS_KEY).catch(() => null);
  return createStore<CompareOptionsState>()((set, get) => ({
    options: parseCompareOptions(stored),
    update(patch) {
      set({ options: { ...get().options, ...patch } });
      workspaceState
        .set(COMPARE_OPTIONS_KEY, serializeCompareOptions(get().options))
        .catch((error: unknown) => onError?.(error));
    },
  }));
}
