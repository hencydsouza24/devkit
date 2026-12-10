import { describe, expect, it } from "vitest";
import { createMergeUndoStore } from "@/tools/json-editor/store/merge-undo-store";
import { createTabsStore } from "@/tools/json-editor/store/tabs-store";
import { setCompare } from "@/tools/json-editor/store/layout-edit";
import { MAX_MERGE_UNDO, STALE_UNDO_MESSAGE, type MergeUndoEntry } from "@/tools/json-editor/view/merge-undo";

const entry = (n: number): MergeUndoEntry => ({
  documentId: "doc",
  side: "right",
  previousText: `before ${n}`,
  writtenText: `after ${n}`,
});

function setup() {
  const tabs = createTabsStore();
  const first = tabs.getState().openTab("left-1");
  const second = tabs.getState().openTab("left-2");
  for (const id of [first, second]) {
    const layout = tabs.getState().layout;
    tabs.getState().setLayout({
      ...layout,
      tabs: layout.tabs.map((tab) =>
        tab.id === id ? { ...tab, right: { documentId: `right-${id}`, mode: "tree" }, compare: true } : tab,
      ),
    });
  }
  return { tabs, first, second, undo: createMergeUndoStore(tabs) };
}

describe("merge undo store", () => {
  it("keeps a separate stack per tab, newest first", () => {
    const { undo, first, second } = setup();
    undo.getState().push(first, entry(1));
    undo.getState().push(first, entry(2));
    undo.getState().push(second, entry(3));
    expect(undo.getState().stacks[first]?.map((item) => item.previousText)).toEqual(["before 2", "before 1"]);
    expect(undo.getState().stacks[second]).toEqual([entry(3)]);
  });

  it("keeps the last 10 merges of a tab", () => {
    const { undo, first } = setup();
    for (let n = 1; n <= MAX_MERGE_UNDO + 2; n++) undo.getState().push(first, entry(n));
    expect(undo.getState().stacks[first]).toHaveLength(MAX_MERGE_UNDO);
  });

  it("takes the newest merge atomically and leaves the rest", () => {
    const { undo, first } = setup();
    undo.getState().push(first, entry(1));
    undo.getState().push(first, entry(2));
    const plan = undo.getState().take(first, () => "after 2");
    expect(plan).toMatchObject({ ok: true, entry: entry(2) });
    expect(undo.getState().stacks[first]).toEqual([entry(1)]);
  });

  it("refuses a stale entry, dropping only it", () => {
    const { undo, first } = setup();
    undo.getState().push(first, entry(1));
    undo.getState().push(first, entry(2));
    const plan = undo.getState().take(first, () => "edited");
    expect(plan).toMatchObject({ ok: false, message: STALE_UNDO_MESSAGE });
    expect(undo.getState().stacks[first]).toEqual([entry(1)]);
  });

  it("puts back only the entry that was taken", () => {
    const { undo, first } = setup();
    undo.getState().push(first, entry(1));
    undo.getState().push(first, entry(2));
    const plan = undo.getState().take(first, () => "after 2");
    // A merge recorded while the undo was in flight stays.
    undo.getState().push(first, entry(3));
    if (plan.ok) undo.getState().restore(first, plan.entry);
    expect(undo.getState().stacks[first]?.map((item) => item.previousText)).toEqual(["before 2", "before 3", "before 1"]);
  });

  it("keeps the history when another tab is activated or the layout changes otherwise", () => {
    const { undo, tabs, first, second } = setup();
    undo.getState().push(first, entry(1));
    tabs.getState().activateTab(second);
    tabs.getState().activateTab(first);
    tabs.getState().moveTab(0, 1);
    expect(undo.getState().stacks[first]).toEqual([entry(1)]);
  });

  it("clears a tab's history when the tab closes, leaving the others", () => {
    const { undo, tabs, first, second } = setup();
    undo.getState().push(first, entry(1));
    undo.getState().push(second, entry(2));
    tabs.getState().closeTab(first);
    expect(undo.getState().stacks[first]).toBeUndefined();
    expect(undo.getState().stacks[second]).toEqual([entry(2)]);
  });

  it("clears a tab's history when compare is turned off for it", () => {
    const { undo, tabs, first, second } = setup();
    undo.getState().push(first, entry(1));
    undo.getState().push(second, entry(2));
    tabs.getState().setLayout(setCompare(tabs.getState().layout, first, false));
    expect(undo.getState().stacks[first]).toBeUndefined();
    expect(undo.getState().stacks[second]).toEqual([entry(2)]);
  });

  it("clears a tab's history when its right panel is removed", () => {
    const { undo, tabs, first } = setup();
    undo.getState().push(first, entry(1));
    const layout = tabs.getState().layout;
    tabs.getState().setLayout({ ...layout, tabs: layout.tabs.map((tab) => (tab.id === first ? { ...tab, right: null } : tab)) });
    expect(undo.getState().stacks[first]).toBeUndefined();
  });
});
