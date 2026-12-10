import { describe, expect, it } from "vitest";
import {
  addRightPanel,
  isDocumentReferenced,
  panelDocumentId,
  removeRightPanel,
  setCompare,
  setPanelDocument,
  setPanelMode,
  tabDocumentIds,
} from "@/tools/json-editor/store/layout-edit";
import type { Layout } from "@/tools/json-editor/store/layout";

const layout: Layout = {
  tabs: [
    { id: "t1", left: { documentId: "a", mode: "text" }, right: null, compare: false },
    {
      id: "t2",
      left: { documentId: "b", mode: "tree" },
      right: { documentId: "c", mode: "text" },
      compare: true,
    },
  ],
  activeTabId: "t1",
};

describe("layout edits", () => {
  it("sets one panel's mode and leaves the rest alone", () => {
    const next = setPanelMode(layout, { tabId: "t2", side: "right" }, "tree");
    expect(next.tabs[1]?.right).toEqual({ documentId: "c", mode: "tree" });
    expect(next.tabs[1]?.left).toEqual(layout.tabs[1]?.left);
    expect(next.tabs[0]).toBe(layout.tabs[0]);
  });

  it("ignores a missing tab or an absent right panel", () => {
    expect(setPanelMode(layout, { tabId: "nope", side: "left" }, "tree")).toBe(layout);
    expect(setPanelMode(layout, { tabId: "t1", side: "right" }, "tree")).toBe(layout);
  });

  it("swaps the document in a panel and keeps its mode", () => {
    const next = setPanelDocument(layout, { tabId: "t2", side: "left" }, "z");
    expect(next.tabs[1]?.left).toEqual({ documentId: "z", mode: "tree" });
    expect(panelDocumentId(next, { tabId: "t2", side: "left" })).toBe("z");
  });

  it("adds and removes the right panel; removing it turns compare off", () => {
    const added = addRightPanel(layout, "t1", "d");
    expect(added.tabs[0]?.right).toEqual({ documentId: "d", mode: "text" });
    const removed = removeRightPanel(layout, "t2");
    expect(removed.tabs[1]?.right).toBeNull();
    expect(removed.tabs[1]?.compare).toBe(false);
  });

  it("does not replace an existing right panel when adding", () => {
    expect(addRightPanel(layout, "t2", "d")).toBe(layout);
  });

  it("reads a panel's document id", () => {
    expect(panelDocumentId(layout, { tabId: "t1", side: "left" })).toBe("a");
    expect(panelDocumentId(layout, { tabId: "t1", side: "right" })).toBeNull();
    expect(panelDocumentId(layout, { tabId: "zz", side: "left" })).toBeNull();
  });

  it("lists a tab's documents without duplicates", () => {
    expect(tabDocumentIds(layout, "t2")).toEqual(["b", "c"]);
    const same = addRightPanel(layout, "t1", "a");
    expect(tabDocumentIds(same, "t1")).toEqual(["a"]);
    expect(tabDocumentIds(layout, "zz")).toEqual([]);
  });

  it("finds references, optionally ignoring a tab or one panel", () => {
    expect(isDocumentReferenced(layout, "a")).toBe(true);
    expect(isDocumentReferenced(layout, "nope")).toBe(false);
    expect(isDocumentReferenced(layout, "a", { tabId: "t1" })).toBe(false);
    expect(isDocumentReferenced(layout, "c", { tabId: "t2", side: "right" })).toBe(false);
    expect(isDocumentReferenced(layout, "b", { tabId: "t2", side: "right" })).toBe(true);
  });

  describe("setCompare", () => {
    it("turns compare on and puts both panels in tree mode", () => {
      const next = setCompare(layout, "t2", true);
      expect(next.tabs[1]).toEqual({
        id: "t2",
        left: { documentId: "b", mode: "tree" },
        right: { documentId: "c", mode: "tree" },
        compare: true,
      });
    });

    it("turns compare off and keeps both panels and their modes", () => {
      const on = setCompare(layout, "t2", true);
      const off = setCompare(on, "t2", false);
      expect(off.tabs[1]).toEqual({ ...on.tabs[1], compare: false });
      expect(off.tabs[1]?.right).not.toBeNull();
    });

    it("does nothing without a right panel or for an unknown tab", () => {
      expect(setCompare(layout, "t1", true)).toBe(layout);
      expect(setCompare(layout, "nope", true)).toBe(layout);
    });
  });
});
