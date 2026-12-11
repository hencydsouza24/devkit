import { describe, expect, it } from "vitest";
import { moveItem } from "@/ui/organisms/tab-strip/move-item";

describe("moveItem", () => {
  const items = ["a", "b", "c"];

  it("moves an item forward and backward", () => {
    expect(moveItem(items, 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(items, 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(items, 0, 1)).toEqual(["b", "a", "c"]);
  });

  it("clamps the target into range", () => {
    expect(moveItem(items, 0, 99)).toEqual(["b", "c", "a"]);
    expect(moveItem(items, 2, -5)).toEqual(["c", "a", "b"]);
  });

  it("returns the same array for a no-op or an out-of-range source", () => {
    expect(moveItem(items, 1, 1)).toBe(items);
    expect(moveItem(items, 7, 0)).toBe(items);
    expect(moveItem(items, -1, 0)).toBe(items);
    expect(moveItem(items, Number.NaN, 0)).toBe(items);
  });

  it("does not mutate the input", () => {
    moveItem(items, 0, 2);
    expect(items).toEqual(["a", "b", "c"]);
  });
});
