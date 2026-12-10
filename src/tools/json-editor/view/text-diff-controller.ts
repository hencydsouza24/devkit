import { byteLength, checkSize } from "@/tools/json-editor/logic/content";
import {
  collapseUnchanged,
  diffText,
  mergeHunk,
  type CollapsedRow,
  type DiffRow,
  type TextDiffOptions,
  type TextDiffResult,
} from "@/tools/json-editor/logic/text-diff";

export type { CompareView } from "@/tools/json-editor/compare-options";

export const MAX_COMBINED_LINES = 200_000;
export const MAX_WRAP_ROWS = 5_000;
export const CONTEXT_LINES = 3;

export type TextDiffState =
  | { status: "unavailable"; reason: string }
  | {
      status: "ready";
      result: TextDiffResult;
      /** The texts the result was computed from: a merge is only valid against these. */
      source: { leftText: string; rightText: string };
    };

export interface TextDiffInput {
  leftText: string;
  rightText: string;
  options: TextDiffOptions;
}

function countLines(text: string): number {
  if (text === "") return 0;
  let count = 1;
  let at = text.indexOf("\n");
  while (at !== -1 && at < text.length - 1) {
    count++;
    at = text.indexOf("\n", at + 1);
  }
  return count;
}

function sideTooBig(side: "Left" | "Right", text: string): string | null {
  const size = checkSize(byteLength(text), "compare");
  return size.allowed ? null : `${side} side: ${size.reason}`;
}

export function deriveTextDiffState({ leftText, rightText, options }: TextDiffInput): TextDiffState {
  const tooBig = sideTooBig("Left", leftText) ?? sideTooBig("Right", rightText);
  if (tooBig) return { status: "unavailable", reason: `${tooBig}: too large to diff as text` };
  if (countLines(leftText) + countLines(rightText) > MAX_COMBINED_LINES) {
    return {
      status: "unavailable",
      reason: `Over ${MAX_COMBINED_LINES.toLocaleString("en-US")} lines in total: too large to diff as text`,
    };
  }
  return {
    status: "ready",
    result: diffText(leftText, rightText, options),
    source: { leftText, rightText },
  };
}

export function canWrap(result: TextDiffResult): boolean {
  return result.rows.length <= MAX_WRAP_ROWS;
}

export type MergePlan = { ok: true; left: string; right: string } | { ok: false; message: string };

export interface MergeRequest {
  state: TextDiffState | null;
  /** The documents' texts right now. */
  current: { leftText: string; rightText: string };
  hunkId: number;
  direction: "toLeft" | "toRight";
}

/**
 * A hunk addresses lines of the texts it was computed from, and `mergeHunk` only checks that
 * the lines exist. So a merge is planned only against a diff of the texts as they are now.
 */
export function planMerge({ state, current, hunkId, direction }: MergeRequest): MergePlan {
  if (state?.status !== "ready") return { ok: false, message: "There is no up-to-date diff to merge from" };
  if (state.source.leftText !== current.leftText || state.source.rightText !== current.rightText) {
    return { ok: false, message: "The text changed since this diff was computed: wait for it to update, then merge" };
  }
  const hunk = state.result.hunks.find((item) => item.id === hunkId);
  if (!hunk) return { ok: false, message: "That change is no longer in the diff" };
  try {
    return { ok: true, ...mergeHunk(current.leftText, current.rightText, hunk, direction) };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Could not merge this change: ${detail}` };
  }
}

/** The rows to show: unchanged runs folded to the context, except the ones the user opened. */
export function hideUnchanged(
  rows: DiffRow[],
  hide: boolean,
  expanded: ReadonlySet<number>,
): (DiffRow | CollapsedRow)[] {
  if (!hide) return rows;
  return applyExpansions(collapseUnchanged(rows, CONTEXT_LINES), rows, expanded);
}

export function applyExpansions(
  folded: (DiffRow | CollapsedRow)[],
  rows: DiffRow[],
  expanded: ReadonlySet<number>,
): (DiffRow | CollapsedRow)[] {
  if (expanded.size === 0) return folded;
  return folded.flatMap((row) =>
    row.kind === "collapsed" && expanded.has(row.firstRowIndex)
      ? rows.slice(row.firstRowIndex, row.firstRowIndex + row.count)
      : [row],
  );
}
