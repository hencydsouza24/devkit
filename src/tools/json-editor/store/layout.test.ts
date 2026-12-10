import { describe, expect, it } from "vitest";
import {
  layoutDocumentIds,
  moveTab,
  parseLayout,
  serializeLayout,
  type Layout,
  type TabLayout,
} from "@/tools/json-editor/store/layout";

function tab(id: string, left: string, right: string | null = null, compare = false): TabLayout {
  return {
    id,
    left: { documentId: left, mode: "text" },
    right: right ? { documentId: right, mode: "tree" } : null,
    compare,
  };
}

describe("layout", () => {
  it("round-trips through serialize and parse", () => {
    const layout: Layout = {
      tabs: [tab("t1", "d1"), tab("t2", "d2", "d3", true)],
      activeTabId: "t2",
    };
    const parsed = parseLayout(serializeLayout(layout), new Set(["d1", "d2", "d3"]));
    expect(parsed).toEqual(layout);
  });

  it.each(["garbage", "", "null", "42", "[]", '{"tabs":"x"}', '{"tabs":[null,1,{}]}'])(
    "returns an empty layout for unusable input %j",
    (raw) => {
      expect(parseLayout(raw, new Set(["d1"]))).toEqual({ tabs: [], activeTabId: null });
    },
  );

  it("returns an empty layout for null", () => {
    expect(parseLayout(null, new Set())).toEqual({ tabs: [], activeTabId: null });
  });

  it("drops a right panel whose document is gone and turns compare off", () => {
    const raw = serializeLayout({ tabs: [tab("t1", "d1", "gone", true)], activeTabId: "t1" });
    const parsed = parseLayout(raw, new Set(["d1"]));
    expect(parsed.tabs).toEqual([tab("t1", "d1", null, false)]);
  });

  it("removes a tab whose left document is gone and repairs the active tab", () => {
    const raw = serializeLayout({
      tabs: [tab("t1", "gone"), tab("t2", "d2")],
      activeTabId: "t1",
    });
    const parsed = parseLayout(raw, new Set(["d2"]));
    expect(parsed.tabs.map((t) => t.id)).toEqual(["t2"]);
    expect(parsed.activeTabId).toBe("t2");
  });

  it("drops malformed panels and duplicate tab ids", () => {
    const raw = JSON.stringify({
      tabs: [
        { id: "t1", left: { documentId: "d1", mode: "bogus" }, right: null, compare: false },
        { id: "t2", left: { documentId: "d1", mode: "text" }, right: { documentId: 3 } },
        { id: "t2", left: { documentId: "d1", mode: "tree" }, right: null, compare: false },
      ],
      activeTabId: "nope",
    });
    const parsed = parseLayout(raw, new Set(["d1"]));
    expect(parsed.tabs).toEqual([tab("t2", "d1")]);
    expect(parsed.activeTabId).toBe("t2");
  });

  it("lists every referenced document id once, without needing the ids to exist", () => {
    const raw = serializeLayout({
      tabs: [tab("t1", "d1", "d2"), tab("t2", "d1")],
      activeTabId: null,
    });
    expect(layoutDocumentIds(raw).sort()).toEqual(["d1", "d2"]);
    expect(layoutDocumentIds("garbage")).toEqual([]);
  });

  describe("moveTab", () => {
    const layout: Layout = {
      tabs: [tab("a", "d"), tab("b", "d"), tab("c", "d")],
      activeTabId: "a",
    };
    const ids = (l: Layout) => l.tabs.map((t) => t.id);

    it("reorders", () => {
      expect(ids(moveTab(layout, 0, 2))).toEqual(["b", "c", "a"]);
      expect(ids(moveTab(layout, 2, 0))).toEqual(["c", "a", "b"]);
    });

    it("clamps the target into range", () => {
      expect(ids(moveTab(layout, 0, 99))).toEqual(["b", "c", "a"]);
      expect(ids(moveTab(layout, 2, -5))).toEqual(["c", "a", "b"]);
    });

    it("leaves the layout alone for an out-of-range source and does not mutate", () => {
      expect(moveTab(layout, 7, 0)).toBe(layout);
      expect(moveTab(layout, -1, 0)).toBe(layout);
      moveTab(layout, 0, 2);
      expect(ids(layout)).toEqual(["a", "b", "c"]);
    });

    it("keeps the active tab", () => {
      expect(moveTab(layout, 0, 2).activeTabId).toBe("a");
    });
  });
});
