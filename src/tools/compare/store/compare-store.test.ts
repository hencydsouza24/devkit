import { beforeEach, describe, expect, it } from "vitest";
import { createTab, hasUnsavedWork, selectActiveTab, useCompareStore } from "./compare-store";

const store = () => useCompareStore.getState();
const active = () => selectActiveTab(store());

describe("useCompareStore", () => {
  beforeEach(() => {
    const tab = createTab("Compare 1");
    useCompareStore.setState({ tabs: [tab], activeId: tab.id });
  });

  it("edits, swaps, renames and clears the sides of the active tab only", () => {
    const first = active().id;
    store().newTab();
    store().setSideFile("left", "a.txt", "alpha");
    store().renameSide("right", "after");
    store().setSideText("right", "beta");
    store().swap();
    expect(active()).toMatchObject({ name: "Compare 2", leftText: "beta", leftLabel: "after", rightLabel: "a.txt" });

    store().clear("left");
    expect(active()).toMatchObject({ leftText: "", leftLabel: "Original", rightText: "alpha" });
    expect(store().tabs.find((tab) => tab.id === first)).toMatchObject({ leftText: "", rightText: "" });
  });

  it("tracks unsaved work, including edits made while saving", () => {
    expect(hasUnsavedWork(active())).toBe(false);
    store().setSideText("left", "one");
    expect(hasUnsavedWork(active())).toBe(true);

    const written = active();
    store().markSaved(written);
    expect(hasUnsavedWork(active())).toBe(false);

    store().setSideText("left", "two");
    store().markSaved(written);
    expect(active()).toMatchObject({ saved: true, dirty: true });
  });

  it("replaces an untouched tab, reuses an open saved one and never runs out of tabs", () => {
    const saved = createTab("Kept", { leftText: "x" });
    store().openSaved(saved);
    expect(store().tabs).toHaveLength(1);
    store().openRequest({ leftText: "1", rightText: "2", leftLabel: "l", rightLabel: "r", view: "json" });
    expect(store().tabs.map((tab) => tab.name)).toEqual(["Kept", "Compare 1"]);
    store().openSaved(saved);
    expect(store().tabs).toHaveLength(2);
    expect(store().activeId).toBe(saved.id);

    for (const tab of store().tabs) store().close(tab.id);
    expect(store().tabs).toHaveLength(1);
    expect(hasUnsavedWork(active())).toBe(false);
  });

  it("carries the old single comparison over and never persists a saved tab without its text", () => {
    const { migrate, partialize } = useCompareStore.persist.getOptions();
    const migrated = migrate!({ leftText: "a", rightText: "b", leftLabel: "x", rightLabel: "y" }, 0);
    expect((migrated as ReturnType<typeof store>).tabs[0]).toMatchObject({ leftText: "a", rightLabel: "y" });

    const big = "x".repeat(600 * 1024);
    const tabs = [createTab("saved", { leftText: big, saved: true }), createTab("scratch", { leftText: big })];
    const kept = partialize!({ ...store(), tabs }) as ReturnType<typeof store>;
    expect(kept.tabs.map((tab) => [tab.name, tab.leftText])).toEqual([["scratch", ""]]);
  });
});
