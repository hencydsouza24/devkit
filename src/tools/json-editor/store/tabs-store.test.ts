import { describe, expect, it } from "vitest";
import { createTabsStore } from "@/tools/json-editor/store/tabs-store";

const ids = (store: ReturnType<typeof createTabsStore>) =>
  store.getState().layout.tabs.map((tab) => tab.id);

describe("tabs store", () => {
  it("opens tabs in order and activates the newest", () => {
    const store = createTabsStore();
    const a = store.getState().openTab("d1");
    const b = store.getState().openTab("d2", "tree");
    expect(ids(store)).toEqual([a, b]);
    expect(store.getState().layout.activeTabId).toBe(b);
    expect(store.getState().layout.tabs[1]).toMatchObject({
      left: { documentId: "d2", mode: "tree" },
      right: null,
      compare: false,
    });
  });

  it("closing the active tab activates its neighbour, then null when empty", () => {
    const store = createTabsStore();
    const a = store.getState().openTab("d1");
    const b = store.getState().openTab("d2");
    const c = store.getState().openTab("d3");
    store.getState().activateTab(b);
    store.getState().closeTab(b);
    expect(store.getState().layout.activeTabId).toBe(c);
    store.getState().closeTab(c);
    expect(store.getState().layout.activeTabId).toBe(a);
    store.getState().closeTab(a);
    expect(store.getState().layout).toEqual({ tabs: [], activeTabId: null });
  });

  it("closing an inactive tab keeps the active one", () => {
    const store = createTabsStore();
    const a = store.getState().openTab("d1");
    const b = store.getState().openTab("d2");
    store.getState().closeTab(a);
    expect(store.getState().layout.activeTabId).toBe(b);
  });

  it("ignores activating or closing an unknown tab", () => {
    const store = createTabsStore();
    const a = store.getState().openTab("d1");
    store.getState().activateTab("nope");
    store.getState().closeTab("nope");
    expect(store.getState().layout.activeTabId).toBe(a);
    expect(ids(store)).toEqual([a]);
  });

  it("reorders tabs", () => {
    const store = createTabsStore();
    const a = store.getState().openTab("d1");
    const b = store.getState().openTab("d2");
    store.getState().moveTab(0, 1);
    expect(ids(store)).toEqual([b, a]);
  });
});
