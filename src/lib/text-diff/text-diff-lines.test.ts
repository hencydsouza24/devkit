import { describe, expect, it } from "vitest";
import { diffText, mergeHunk, type TextDiffOptions } from "./text-diff";

// Near the line-diff bound these take ~1 s alone and several seconds when the suite runs in parallel.
const HEAVY = 30_000;
const PLAIN: TextDiffOptions = { ignoreWhitespace: false, ignoreCase: false, precision: "word" };

function numbered(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `line ${i + 1}`);
}

function scattered(total: number, edits: number): { left: string; right: string } {
  const lines = numbered(total);
  const changed = lines.slice();
  for (let i = 0; i < edits; i++) changed[Math.floor((i * total) / edits)] = `edited ${i}`;
  return { left: lines.join("\n"), right: changed.join("\n") };
}

describe("diffText: line diff bound", () => {
  it("does not flag a normal diff as approximate", () => {
    expect(diffText("a\nb\nc", "a\nX\nc", PLAIN).lineDiffApproximate).toBe(false);
    expect(diffText("", "a", PLAIN).lineDiffApproximate).toBe(false);
  });

  it("keeps a diff with 1,500 scattered edits exact and not flagged", () => {
    const { left, right } = scattered(10_000, 1_500);
    const result = diffText(left, right, PLAIN);
    expect(result.lineDiffApproximate).toBe(false);
    expect(result.hunks).toHaveLength(1_500);
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 1_500 });
  }, HEAVY);

  it("flags the coarse fallback when too many lines differ, and the diff is still valid", () => {
    const { left, right } = scattered(10_000, 3_000);
    const result = diffText(left, right, PLAIN);
    expect(result.lineDiffApproximate).toBe(true);
    expect(result.rows.filter((row) => row.left !== null)).toHaveLength(10_000);
    expect(result.rows.filter((row) => row.right !== null)).toHaveLength(10_000);
    expect(result.hunks).toHaveLength(1);
    const merged = mergeHunk(left, right, result.hunks[0], "toRight");
    expect(merged.right).toBe(left);
    expect(diffText(merged.left, merged.right, PLAIN).hunks).toEqual([]);
  }, HEAVY);
});
