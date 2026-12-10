import { describe, expect, it } from "vitest";
import { diffText, type TextDiffOptions } from "@/tools/json-editor/logic/text-diff";
import {
  MAX_COMBINED_LINES,
  MAX_WRAP_ROWS,
  applyExpansions,
  canWrap,
  deriveTextDiffState,
  planMerge,
  type TextDiffState,
} from "@/tools/json-editor/view/text-diff-controller";
import { collapseUnchanged } from "@/tools/json-editor/logic/text-diff";

const OPTIONS: TextDiffOptions = { ignoreWhitespace: false, ignoreCase: false, precision: "word" };
const MB = 1024 * 1024;

function ready(leftText: string, rightText: string): Extract<TextDiffState, { status: "ready" }> {
  const state = deriveTextDiffState({ leftText, rightText, options: OPTIONS });
  if (state.status !== "ready") throw new Error("expected a ready state");
  return state;
}

describe("deriveTextDiffState", () => {
  it("is unavailable when a side is over the compare size limit", () => {
    const big = "a".repeat(5 * MB + 1);
    const left = deriveTextDiffState({ leftText: big, rightText: "x", options: OPTIONS });
    expect(left).toEqual({ status: "unavailable", reason: expect.stringMatching(/^Left side: Over the 5 MB limit/) });
    const right = deriveTextDiffState({ leftText: "x", rightText: big, options: OPTIONS });
    expect(right).toEqual({ status: "unavailable", reason: expect.stringMatching(/^Right side: Over the 5 MB limit/) });
  });

  it("is unavailable when the sides together have over 200,000 lines", () => {
    const lines = "\n".repeat(MAX_COMBINED_LINES / 2);
    const state = deriveTextDiffState({ leftText: lines, rightText: `${lines}\n`, options: OPTIONS });
    expect(state.status).toBe("unavailable");
    expect(state).toMatchObject({ reason: expect.stringContaining("too large to diff as text") });
  });

  it("allows exactly 200,000 lines combined", () => {
    const half = "x\n".repeat(MAX_COMBINED_LINES / 2);
    expect(deriveTextDiffState({ leftText: half, rightText: half, options: OPTIONS }).status).toBe("ready");
  });

  it("is ready when both sides are invalid JSON", () => {
    const state = ready("{not json", "[1, 2,");
    expect(state.result.hunks).toHaveLength(1);
  });

  it("finds no hunks in equal text", () => {
    const state = ready('{\n  "a": 1\n}\n', '{\n  "a": 1\n}\n');
    expect(state.result.hunks).toEqual([]);
    expect(state.result.counts).toEqual({ added: 0, removed: 0, changed: 0 });
  });

  it("keeps the texts the result was computed from", () => {
    const state = ready("a\n", "b\n");
    expect(state.source).toEqual({ leftText: "a\n", rightText: "b\n" });
  });
});

describe("canWrap", () => {
  const rows = (count: number) => ({
    ...diffText("", "", OPTIONS),
    rows: new Array(count).fill(null),
  });

  it("allows wrap up to 5,000 rows and no more", () => {
    expect(canWrap(rows(MAX_WRAP_ROWS) as never)).toBe(true);
    expect(canWrap(rows(MAX_WRAP_ROWS + 1) as never)).toBe(false);
  });
});

describe("planMerge", () => {
  const left = "one\ntwo\nthree\n";
  const right = "one\n2\nthree\n";

  it("copies a hunk across using a diff of the current texts", () => {
    const state = ready(left, right);
    const plan = planMerge({ state, current: { leftText: left, rightText: right }, hunkId: 0, direction: "toRight" });
    expect(plan).toEqual({ ok: true, left, right: left });
  });

  it("refuses when the texts changed since the diff was computed", () => {
    const state = ready(left, right);
    const plan = planMerge({
      state,
      current: { leftText: left, rightText: `${right}extra\n` },
      hunkId: 0,
      direction: "toRight",
    });
    expect(plan).toEqual({ ok: false, message: expect.stringContaining("changed") });
  });

  it("refuses without a ready diff", () => {
    const plan = planMerge({ state: null, current: { leftText: left, rightText: right }, hunkId: 0, direction: "toLeft" });
    expect(plan.ok).toBe(false);
  });

  it("refuses an unknown hunk", () => {
    const state = ready(left, right);
    const plan = planMerge({ state, current: { leftText: left, rightText: right }, hunkId: 9, direction: "toLeft" });
    expect(plan).toEqual({ ok: false, message: expect.stringContaining("no longer") });
  });

  it("turns the RangeError of a hunk that does not fit into a refusal", () => {
    const state = ready(left, right);
    // A hand-made state whose source matches the current texts but whose hunk does not fit them.
    const forged: TextDiffState = {
      ...state,
      result: { ...state.result, hunks: [{ id: 0, leftStart: 50, leftCount: 1, rightStart: 50, rightCount: 1 }] },
    };
    const plan = planMerge({ state: forged, current: { leftText: left, rightText: right }, hunkId: 0, direction: "toLeft" });
    expect(plan).toEqual({ ok: false, message: expect.stringContaining("Could not merge") });
  });
});

describe("applyExpansions", () => {
  const text = (n: number) => Array.from({ length: n }, (_, i) => `line ${i}\n`).join("");

  it("restores the rows of an expanded collapsed row and keeps the others folded", () => {
    const left = `${text(20)}A\n${text(20)}B\n${text(20)}`;
    const right = `${text(20)}a\n${text(20)}b\n${text(20)}`;
    const { rows } = diffText(left, right, OPTIONS);
    const folded = collapseUnchanged(rows, 3);
    const collapsed = folded.filter((row) => row.kind === "collapsed");
    expect(collapsed).toHaveLength(3);
    const first = collapsed[0];
    if (first?.kind !== "collapsed") throw new Error("expected a collapsed row");
    const shown = applyExpansions(folded, rows, new Set([first.firstRowIndex]));
    expect(shown.filter((row) => row.kind === "collapsed")).toHaveLength(2);
    expect(shown).toHaveLength(folded.length - 1 + first.count);
  });
});
