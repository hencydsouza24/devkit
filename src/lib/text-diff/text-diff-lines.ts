import { diffLines } from "diff";
import { hasFinalEol, type Doc } from "./text-diff-doc";
import type { TextDiffOptions } from "./text-diff-types";

export interface Op {
  type: "equal" | "insert" | "remove";
  count: number;
}

export interface LineOps {
  ops: Op[];
  /** True when jsdiff hit its edit-length bound and the changed span was diffed coarsely. */
  approximate: boolean;
}

/** Inserted plus removed lines; about 2,250 modified lines. Chosen by timing, see the report. */
const MAX_EDIT_LENGTH = 4_500;

function lineKey(line: string, options: TextDiffOptions): string {
  let key = line;
  if (options.ignoreWhitespace) key = key.replace(/\s+/g, " ").trim();
  if (options.ignoreCase) key = key.toLowerCase();
  return key;
}

/**
 * One comparison token per line. Every line but an unterminated last one carries its
 * newline, so a difference that is only the final newline is a real difference. CRLF and
 * LF are not distinguished.
 */
export function lineTokens(doc: Doc, options: TextDiffOptions): string[] {
  const last = doc.lines.length - 1;
  return doc.lines.map(
    (line, i) => lineKey(line, options) + (i < last || hasFinalEol(doc) ? "\n" : ""),
  );
}

function replaceAll(leftCount: number, rightCount: number): Op[] {
  const ops: Op[] = [];
  if (leftCount > 0) ops.push({ type: "remove", count: leftCount });
  if (rightCount > 0) ops.push({ type: "insert", count: rightCount });
  return ops;
}

/**
 * Trims the common prefix and suffix, then runs jsdiff over the middle only, so one edit in
 * a huge document stays cheap. If jsdiff gives up (maxEditLength) the middle becomes one
 * removal plus one insertion: coarse, but still a valid diff, reported as `approximate`.
 */
export function lineOps(left: string[], right: string[]): LineOps {
  const max = Math.min(left.length, right.length);
  let prefix = 0;
  while (prefix < max && left[prefix] === right[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < max - prefix &&
    left[left.length - 1 - suffix] === right[right.length - 1 - suffix]
  ) {
    suffix++;
  }
  const midLeft = left.slice(prefix, left.length - suffix);
  const midRight = right.slice(prefix, right.length - suffix);

  let middle: Op[];
  let approximate = false;
  if (midLeft.length === 0 || midRight.length === 0) {
    middle = replaceAll(midLeft.length, midRight.length);
  } else {
    const changes = diffLines(midLeft.join(""), midRight.join(""), {
      maxEditLength: MAX_EDIT_LENGTH,
    });
    middle = changes
      ? changes.map((change) => ({
          type: change.added ? "insert" : change.removed ? "remove" : "equal",
          count: change.count,
        }))
      : [];
    const leftSpan = middle.reduce((n, op) => n + (op.type === "insert" ? 0 : op.count), 0);
    const rightSpan = middle.reduce((n, op) => n + (op.type === "remove" ? 0 : op.count), 0);
    if (!changes || leftSpan !== midLeft.length || rightSpan !== midRight.length) {
      middle = replaceAll(midLeft.length, midRight.length);
      approximate = true;
    }
  }
  const ops: Op[] = [{ type: "equal", count: prefix }, ...middle, { type: "equal", count: suffix }];
  return { ops: ops.filter((op) => op.count > 0), approximate };
}
