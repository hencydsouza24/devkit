import { createStore, type StoreApi } from "zustand/vanilla";
import type { Layout } from "@/tools/json-editor/store/layout";
import type { TabsStore } from "@/tools/json-editor/store/tabs-store";
import {
  MAX_MERGE_UNDO,
  planUndo,
  pushMergeUndo,
  type MergeUndoEntry,
  type UndoPlan,
} from "@/tools/json-editor/view/merge-undo";

export interface MergeUndoState {
  /** Per tab id, newest merge first. */
  stacks: Record<string, MergeUndoEntry[]>;
  push(tabId: string, entry: MergeUndoEntry): void;
  /** Pops the newest merge of the tab in one update, or refuses it as stale (see `planUndo`). */
  take(tabId: string, currentText: (documentId: string) => string | undefined): UndoPlan;
  /** Puts back an entry that `take` returned but whose restore failed; anything pushed since stays. */
  restore(tabId: string, entry: MergeUndoEntry): void;
  clear(tabId: string): void;
}

export type MergeUndoStore = StoreApi<MergeUndoState>;

function withStack(stacks: Record<string, MergeUndoEntry[]>, tabId: string, stack: MergeUndoEntry[]) {
  const { [tabId]: _old, ...others } = stacks;
  return stack.length === 0 ? others : { ...others, [tabId]: stack };
}

/** Only a tab that is still open and comparing keeps a history. */
function pruned(stacks: MergeUndoState["stacks"], layout: Layout): MergeUndoState["stacks"] {
  const keep = new Set(layout.tabs.filter((tab) => tab.compare && tab.right).map((tab) => tab.id));
  const ids = Object.keys(stacks);
  if (ids.every((id) => keep.has(id))) return stacks;
  return Object.fromEntries(ids.filter((id) => keep.has(id)).map((id) => [id, stacks[id] ?? []]));
}

/**
 * Undo history for text merges, per tab. It outlives the text view (switching tabs or between
 * Data and Text keeps it) and is dropped when its tab closes or stops comparing, whichever way
 * the layout changes: one subscription to the tabs covers every path.
 */
export function createMergeUndoStore(tabsStore: TabsStore): MergeUndoStore {
  const store = createStore<MergeUndoState>()((set, get) => ({
    stacks: {},
    push(tabId, entry) {
      set(({ stacks }) => ({ stacks: withStack(stacks, tabId, pushMergeUndo(stacks[tabId] ?? [], entry)) }));
    },
    take(tabId, currentText) {
      const plan = planUndo(get().stacks[tabId] ?? [], currentText);
      set(({ stacks }) => ({ stacks: withStack(stacks, tabId, plan.rest) }));
      return plan;
    },
    restore(tabId, entry) {
      set(({ stacks }) => ({
        stacks: withStack(stacks, tabId, [entry, ...(stacks[tabId] ?? [])].slice(0, MAX_MERGE_UNDO)),
      }));
    },
    clear(tabId) {
      set(({ stacks }) => ({ stacks: withStack(stacks, tabId, []) }));
    },
  }));
  tabsStore.subscribe((state) => {
    const stacks = store.getState().stacks;
    const next = pruned(stacks, state.layout);
    if (next !== stacks) store.setState({ stacks: next });
  });
  return store;
}
