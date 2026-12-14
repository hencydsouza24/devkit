import { inlineChunks } from "./text-diff";
import { lineOps, lineTokens, type Op } from "./text-diff-lines";
import type { Chunk, TextDiffOptions } from "./text-diff-types";

/** A replaced character range in each text, the shape a merge editor's differ returns. */
export interface TextChange {
  fromA: number;
  toA: number;
  fromB: number;
  toB: number;
}

const INLINE_LINE_LIMIT = 10_000;

function split(text: string) {
  const lines = text.split("\n");
  const eols = lines.map((_, i) => (i < lines.length - 1 ? "\n" : ""));
  // starts[n] is one past the newline that the last line does not have.
  const starts = [0];
  for (const line of lines) starts.push(starts[starts.length - 1] + line.length + 1);
  return { lines, eols, starts };
}

/** The changed ranges of one side of a line pair, as [from, to] within the line. */
function changedSpans(chunks: Chunk[]): [number, number][] {
  const spans: [number, number][] = [[0, 0]];
  let at = 0;
  let open = false;
  for (const chunk of chunks) {
    const end = at + chunk.value.length;
    if (chunk.type !== "equal") {
      if (open) spans[spans.length - 1][1] = end;
      else spans.push([at, end]);
    }
    open = chunk.type !== "equal";
    at = end;
  }
  return spans.slice(1);
}

/** Changes between two LF-only texts, honouring the compare options. */
export function textChanges(a: string, b: string, options: TextDiffOptions): TextChange[] {
  const left = split(a);
  const right = split(b);
  const { ops } = lineOps(lineTokens(left, options), lineTokens(right, options));
  const changes: TextChange[] = [];

  function wholeLines(fromLineA: number, toLineA: number, fromLineB: number, toLineB: number) {
    let fromA = left.starts[fromLineA];
    let toA = left.starts[toLineA];
    let fromB = right.starts[fromLineB];
    let toB = right.starts[toLineB];
    // At the end of a text the newline to take is the one before the block, not after it.
    if (toA > a.length || toB > b.length) {
      fromA = Math.max(0, fromA - 1);
      fromB = Math.max(0, fromB - 1);
      toA = Math.min(a.length, Math.max(fromA, toA - 1 + (fromLineA === 0 ? 1 : 0)));
      toB = Math.min(b.length, Math.max(fromB, toB - 1 + (fromLineB === 0 ? 1 : 0)));
      if (toA === left.starts[toLineA] - 1) toA = a.length;
      if (toB === right.starts[toLineB] - 1) toB = b.length;
    }
    changes.push({ fromA, toA, fromB, toB });
  }

  let atA = 0;
  let atB = 0;
  let removed = 0;
  let inserted = 0;

  function flush() {
    const paired = Math.min(removed, inserted);
    for (let i = 0; i < paired; i++) {
      const x = left.lines[atA + i];
      const y = right.lines[atB + i];
      const startA = left.starts[atA + i];
      const startB = right.starts[atB + i];
      if (x.length > INLINE_LINE_LIMIT || y.length > INLINE_LINE_LIMIT) {
        changes.push({ fromA: startA, toA: startA + x.length, fromB: startB, toB: startB + y.length });
        continue;
      }
      const inline = inlineChunks(x, y, options);
      const spansA = changedSpans(inline.left);
      const spansB = changedSpans(inline.right);
      if (spansA.length === spansB.length) {
        spansA.forEach(([from, to], n) =>
          changes.push({
            fromA: startA + from,
            toA: startA + to,
            fromB: startB + spansB[n][0],
            toB: startB + spansB[n][1],
          }),
        );
      } else {
        changes.push({ fromA: startA, toA: startA + x.length, fromB: startB, toB: startB + y.length });
      }
    }
    if (removed > paired || inserted > paired) {
      wholeLines(atA + paired, atA + removed, atB + paired, atB + inserted);
    }
    atA += removed;
    atB += inserted;
    removed = 0;
    inserted = 0;
  }

  for (const op of ops as Op[]) {
    if (op.type === "remove") removed += op.count;
    else if (op.type === "insert") inserted += op.count;
    else {
      flush();
      atA += op.count;
      atB += op.count;
    }
  }
  flush();
  return changes;
}
