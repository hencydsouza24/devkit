import { diffChars, diffWordsWithSpace } from "diff";
import { parseDoc } from "./text-diff-doc";
import { lineOps, lineTokens } from "./text-diff-lines";
import type { Chunk, DiffRow, Hunk, TextDiffOptions, TextDiffResult } from "./text-diff-types";

export { collapseUnchanged, mergeHunk } from "./text-diff-merge";
export { toUnifiedPatch } from "./text-diff-patch";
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
  const { ops, approximate } = lineOps(
    lineTokens(leftDoc, options),
    lineTokens(rightDoc, options),
  );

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
  return { rows, hunks, counts, inlineApproximate, lineDiffApproximate: approximate };
}
