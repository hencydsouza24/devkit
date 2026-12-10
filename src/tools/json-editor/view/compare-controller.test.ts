import { describe, expect, it } from "vitest";
import type { DiffEntry } from "@/tools/json-editor/logic/compare";
import { SIZE_LIMITS } from "@/tools/json-editor/logic/content";
import {
  decorationKeyOf,
  deriveCompareState,
  diffClassName,
  navigationPath,
  orderEntries,
} from "@/tools/json-editor/view/compare-controller";

const derive = (leftText: string, rightText: string, enabled = true) =>
  deriveCompareState({ enabled, leftText, rightText });

function entry(kind: DiffEntry["kind"], leftPath: string[] | null, rightPath: string[] | null): DiffEntry {
  return { kind, leftPath, rightPath };
}

describe("deriveCompareState", () => {
  it("is off when compare is disabled, whatever the text", () => {
    expect(derive("{", "also bad", false)).toEqual({ status: "off" });
  });

  it("names the left side when it is invalid JSON", () => {
    const state = derive("{", "{}");
    expect(state).toMatchObject({ status: "unavailable" });
    if (state.status === "unavailable") expect(state.reason).toMatch(/^Left side is not valid JSON/);
  });

  it("names the right side when it is invalid JSON", () => {
    const state = derive("{}", "[1,");
    if (state.status !== "unavailable") throw new Error("expected unavailable");
    expect(state.reason).toMatch(/^Right side is not valid JSON/);
  });

  it("names the empty side", () => {
    const state = derive("   ", "{}");
    if (state.status !== "unavailable") throw new Error("expected unavailable");
    expect(state.reason).toBe("Left side is empty");
    const other = derive("{}", "");
    if (other.status !== "unavailable") throw new Error("expected unavailable");
    expect(other.reason).toBe("Right side is empty");
  });

  it("is unavailable when a side is over the per-side compare limit", () => {
    const big = `"${"a".repeat(SIZE_LIMITS.compareBytesPerSide)}"`;
    const state = derive("1", big);
    if (state.status !== "unavailable") throw new Error("expected unavailable");
    expect(state.reason).toBe("Right side: Over the 5 MB limit for compare (per side)");
  });

  it("compares two scalar roots as one change", () => {
    const state = derive("5", "6");
    if (state.status !== "ready") throw new Error("expected ready");
    expect(state.result.entries).toEqual([entry("changed", [], [])]);
    expect(state.leftIndex([])).toBe("changed");
    expect(state.rightIndex([])).toBe("changed");
  });

  it("finds no differences in the same text on both sides", () => {
    const text = '{"a":[1,2,{"b":null}],"c":"x"}';
    const state = derive(text, text);
    if (state.status !== "ready") throw new Error("expected ready");
    expect(state.result.entries).toEqual([]);
  });

  it("ignores key order", () => {
    const state = derive('{"a":1,"b":{"x":1,"y":2}}', '{"b":{"y":2,"x":1},"a":1}');
    if (state.status !== "ready") throw new Error("expected ready");
    expect(state.result.entries).toEqual([]);
  });

  it("compares a document with duplicate keys using the last value", () => {
    const state = derive('{"a":1,"a":2}', '{"a":2}');
    if (state.status !== "ready") throw new Error("expected ready");
    expect(state.result.entries).toEqual([]);
  });

  it("indexes each side by its own paths", () => {
    const state = derive('{"a":1,"gone":true}', '{"a":2,"new":false}');
    if (state.status !== "ready") throw new Error("expected ready");
    expect(state.leftIndex(["a"])).toBe("changed");
    expect(state.leftIndex(["gone"])).toBe("removed");
    expect(state.leftIndex(["new"])).toBeUndefined();
    expect(state.rightIndex(["new"])).toBe("added");
    expect(state.rightIndex(["gone"])).toBeUndefined();
  });
});

describe("orderEntries", () => {
  it("orders by path, comparing array indexes as numbers", () => {
    const ordered = orderEntries([
      entry("changed", ["a", "10"], ["a", "10"]),
      entry("changed", ["a", "2"], ["a", "2"]),
      entry("changed", ["a", "9"], ["a", "9"]),
    ]);
    expect(ordered.map((e) => e.leftPath?.[1])).toEqual(["2", "9", "10"]);
  });

  it("puts a parent path before its descendants and orders object keys by code unit", () => {
    const ordered = orderEntries([
      entry("changed", ["b", "x"], ["b", "x"]),
      entry("removed", ["b"], null),
      entry("changed", ["a"], ["a"]),
    ]);
    expect(ordered.map((e) => navigationPath(e))).toEqual([["a"], ["b"], ["b", "x"]]);
  });

  it("interleaves added, removed and changed entries in document order", () => {
    const ordered = orderEntries([
      entry("added", null, ["z"]),
      entry("removed", ["m"], null),
      entry("changed", ["a"], ["a"]),
    ]);
    expect(ordered.map((e) => e.kind)).toEqual(["changed", "removed", "added"]);
  });

  it("navigates on the right path, falling back to the left", () => {
    expect(navigationPath(entry("changed", ["l"], ["r"]))).toEqual(["r"]);
    expect(navigationPath(entry("removed", ["l"], null))).toEqual(["l"]);
  });

  it("keeps equal paths in their original order and does not mutate the input", () => {
    const first = entry("removed", ["a"], null);
    const second = entry("added", null, ["a"]);
    const input = [first, second];
    expect(orderEntries(input)).toEqual([first, second]);
    expect(input).toEqual([first, second]);
  });
});

describe("diffClassName", () => {
  it("maps each kind to the editor's diff class", () => {
    expect(diffClassName("added")).toBe("diff-added");
    expect(diffClassName("removed")).toBe("diff-removed");
    expect(diffClassName("changed")).toBe("diff-changed");
    expect(diffClassName(undefined)).toBeUndefined();
  });
});

describe("decorationKeyOf", () => {
  it("is stable for one result and changes with a new result or state", () => {
    const a = derive("1", "2");
    const same = decorationKeyOf(a);
    expect(decorationKeyOf(a)).toBe(same);
    const b = derive("1", "3");
    expect(decorationKeyOf(b)).not.toBe(same);
    expect(decorationKeyOf({ status: "off" })).not.toBe(same);
  });
});
