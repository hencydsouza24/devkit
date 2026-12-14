import { describe, expect, it } from "vitest";
import { type TextDiffOptions } from "@/lib/text-diff/text-diff";
import {
  MAX_COMBINED_LINES,
  deriveTextDiffState,
  type TextDiffState,
} from "@/lib/text-diff/text-diff-controller";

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

