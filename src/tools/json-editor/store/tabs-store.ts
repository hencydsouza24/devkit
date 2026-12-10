import { createStore, type StoreApi } from "zustand/vanilla";
import {
  moveTab as moveTabInLayout,
  type Layout,
  type PanelMode,
} from "@/tools/json-editor/store/layout";

export interface TabsState {
  layout: Layout;
  setLayout(layout: Layout): void;
  /** Opens a new tab on the document, makes it active, and returns the tab id. */
  openTab(documentId: string, mode?: PanelMode): string;
  closeTab(tabId: string): void;
  activateTab(tabId: string): void;
  moveTab(from: number, to: number): void;
}

export type TabsStore = StoreApi<TabsState>;

export function createTabsStore(initial?: Layout): TabsStore {
  return createStore<TabsState>()((set) => ({
    layout: initial ?? { tabs: [], activeTabId: null },

    setLayout(layout) {
      set({ layout });
    },

    openTab(documentId, mode = "text") {
      const id = crypto.randomUUID();
      set(({ layout }) => ({
        layout: {
          tabs: [
            ...layout.tabs,
            { id, left: { documentId, mode }, right: null, compare: false },
          ],
          activeTabId: id,
        },
      }));
      return id;
    },

    closeTab(tabId) {
      set(({ layout }) => {
        const index = layout.tabs.findIndex((tab) => tab.id === tabId);
        if (index === -1) return { layout };
        const tabs = layout.tabs.filter((tab) => tab.id !== tabId);
        const activeTabId =
          layout.activeTabId === tabId
            ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? null)
            : layout.activeTabId;
        return { layout: { tabs, activeTabId } };
      });
    },

    activateTab(tabId) {
      set(({ layout }) =>
        layout.tabs.some((tab) => tab.id === tabId)
          ? { layout: { ...layout, activeTabId: tabId } }
          : { layout },
      );
    },

    moveTab(from, to) {
      set(({ layout }) => ({ layout: moveTabInLayout(layout, from, to) }));
    },
  }));
}
