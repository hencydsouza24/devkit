import {
  createTwoFilesPatch,
  diffChars,
  diffLines,
  diffWordsWithSpace,
  FILE_HEADERS_ONLY,
} from "diff";
import { parseDoc, type Doc } from "./text-diff-doc";
import type { Chunk, DiffRow, Hunk, TextDiffOptions, TextDiffResult } from "./text-diff-types";

export { collapseUnchanged, mergeHunk } from "./text-diff-merge";
export type {
  Chunk,
  CollapsedRow,
  DiffRow,
  Hunk,
  Precision,
  TextDiffOptions,
  TextDiffResult,
} from "./text-diff-types";

const INLINE_LINE_LIMIT = 10_000;
const MAX_EDIT_LENGTH = 2_000;
const PATCH_CONTEXT = 3;

interface Op {
  type: "equal" | "insert" | "remove";
  count: number;
}

function lineKey(line: string, options: TextDiffOptions): string {
  let key = line;
  if (options.ignoreWhitespace) key = key.replace(/\s+/g, " ").trim();
  if (options.ignoreCase) key = key.toLowerCase();
  return key;
}

/**
 * One comparison token per line. Every line but an unterminated last one carries its
 * newline, so a difference that is only the final newline is a real difference.
 */
function lineTokens(doc: Doc, options: TextDiffOptions): string[] {
  const last = doc.lines.length - 1;
  return doc.lines.map((line, i) => lineKey(line, options) + (i < last || doc.finalEol ? "\n" : ""));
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
 * removal plus one insertion: coarse, but still a valid diff.
 */
function lineOps(left: string[], right: string[]): Op[] {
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
      : replaceAll(midLeft.length, midRight.length);
    const leftSpan = middle.reduce((n, op) => n + (op.type === "insert" ? 0 : op.count), 0);
    const rightSpan = middle.reduce((n, op) => n + (op.type === "remove" ? 0 : op.count), 0);
    if (leftSpan !== midLeft.length || rightSpan !== midRight.length) {
      middle = replaceAll(midLeft.length, midRight.length);
    }
  }
  const ops: Op[] = [{ type: "equal", count: prefix }, ...middle, { type: "equal", count: suffix }];
  return ops.filter((op) => op.count > 0);
}

function pushChunk(chunks: Chunk[], value: string, type: Chunk["type"]): void {
  if (value === "") return;
  const last = chunks[chunks.length - 1];
  if (last && last.type === type) last.value += value;
  else chunks.push({ value, type });
}

function wholeLine(value: string, type: Chunk["type"]): Chunk[] {
  return [{ value, type }];
}

/**
 * Inline chunks for one removed/inserted pair. Equal chunks keep each side's own text
 * (jsdiff reports the new side's text for both). Falls back to whole-line chunks if the
 * chunks do not reassemble into the original lines.
 */
function inlineChunks(
  left: string,
  right: string,
  options: TextDiffOptions,
): { left: Chunk[]; right: Chunk[] } {
  const whole = { left: wholeLine(left, "remove"), right: wholeLine(right, "insert") };
  const diffOptions = { ignoreCase: options.ignoreCase };
  const changes =
    options.precision === "char"
      ? diffChars(left, right, diffOptions)
      : diffWordsWithSpace(left, right, diffOptions);

  const leftChunks: Chunk[] = [];
  const rightChunks: Chunk[] = [];
  let leftAt = 0;
  for (const change of changes) {
    if (change.added) {
      pushChunk(rightChunks, change.value, "insert");
    } else if (change.removed) {
      pushChunk(leftChunks, change.value, "remove");
      leftAt += change.value.length;
    } else {
      pushChunk(leftChunks, left.slice(leftAt, leftAt + change.value.length), "equal");
      pushChunk(rightChunks, change.value, "equal");
      leftAt += change.value.length;
    }
  }
  const leftText = leftChunks.map((chunk) => chunk.value).join("");
  const rightText = rightChunks.map((chunk) => chunk.value).join("");
  if (leftText !== left || rightText !== right) return whole;
  return { left: leftChunks, right: rightChunks };
}

export function diffText(left: string, right: string, options: TextDiffOptions): TextDiffResult {
  const leftDoc = parseDoc(left);
  const rightDoc = parseDoc(right);
  const ops = lineOps(lineTokens(leftDoc, options), lineTokens(rightDoc, options));

  const rows: DiffRow[] = [];
  const hunks: Hunk[] = [];
  const counts = { added: 0, removed: 0, changed: 0 };
  let inlineApproximate = false;
  let leftAt = 0;
  let rightAt = 0;

  function flushHunk(removed: number, inserted: number): void {
    if (removed === 0 && inserted === 0) return;
    const id = hunks.length;
    hunks.push({
      id,
      leftStart: leftAt,
      leftCount: removed,
      rightStart: rightAt,
      rightCount: inserted,
    });
    const paired = Math.min(removed, inserted);
    for (let i = 0; i < paired; i++) {
      const leftLine = leftDoc.lines[leftAt + i];
      const rightLine = rightDoc.lines[rightAt + i];
      let chunks: { left: Chunk[]; right: Chunk[] };
      if (leftLine.length > INLINE_LINE_LIMIT || rightLine.length > INLINE_LINE_LIMIT) {
        inlineApproximate = true;
        chunks = { left: wholeLine(leftLine, "remove"), right: wholeLine(rightLine, "insert") };
      } else {
        chunks = inlineChunks(leftLine, rightLine, options);
      }
      rows.push({
        kind: "modify",
        left: { line: leftAt + i + 1, chunks: chunks.left },
        right: { line: rightAt + i + 1, chunks: chunks.right },
        hunkId: id,
      });
    }
    for (let i = paired; i < removed; i++) {
      rows.push({
        kind: "remove",
        left: { line: leftAt + i + 1, chunks: wholeLine(leftDoc.lines[leftAt + i], "remove") },
        right: null,
        hunkId: id,
      });
    }
    for (let i = paired; i < inserted; i++) {
      rows.push({
        kind: "insert",
        left: null,
        right: { line: rightAt + i + 1, chunks: wholeLine(rightDoc.lines[rightAt + i], "insert") },
        hunkId: id,
      });
    }
    counts.changed += paired;
    counts.removed += removed - paired;
    counts.added += inserted - paired;
    leftAt += removed;
    rightAt += inserted;
  }

  let pendingRemoved = 0;
  let pendingInserted = 0;
  for (const op of ops) {
    if (op.type === "remove") {
      pendingRemoved += op.count;
    } else if (op.type === "insert") {
      pendingInserted += op.count;
    } else {
      flushHunk(pendingRemoved, pendingInserted);
      pendingRemoved = 0;
      pendingInserted = 0;
      for (let i = 0; i < op.count; i++) {
        rows.push({
          kind: "equal",
          left: { line: leftAt + 1, chunks: wholeLine(leftDoc.lines[leftAt], "equal") },
          right: { line: rightAt + 1, chunks: wholeLine(rightDoc.lines[rightAt], "equal") },
          hunkId: null,
        });
        leftAt++;
        rightAt++;
      }
    }
  }
  flushHunk(pendingRemoved, pendingInserted);
  return { rows, hunks, counts, inlineApproximate };
}

/**
 * Standard unified diff. CRLF and LF compare equal, as in the diff view. Identical input
 * gives just the two file header lines (`--- ` and `+++ `) and no `@@` hunks.
 */
export function toUnifiedPatch(
  left: string,
  right: string,
  names: { left: string; right: string } = { left: "a.json", right: "b.json" },
): string {
  return createTwoFilesPatch(names.left, names.right, left, right, undefined, undefined, {
    context: PATCH_CONTEXT,
    stripTrailingCr: true,
    headerOptions: FILE_HEADERS_ONLY,
  });
}

