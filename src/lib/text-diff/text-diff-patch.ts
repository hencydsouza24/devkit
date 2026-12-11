import { parseDoc } from "./text-diff-doc";
import { lineOps, lineTokens, type Op } from "./text-diff-lines";

const PATCH_CONTEXT = 3;
const NO_NEWLINE = "\\ No newline at end of file";
const EXACT = { ignoreWhitespace: false, ignoreCase: false, precision: "word" } as const;

interface Run {
  leftAt: number;
  rightAt: number;
  removed: number;
  inserted: number;
}

/** Non-equal stretches of the line ops, with the line each starts at on both sides. */
function runsOf(ops: Op[]): Run[] {
  const runs: Run[] = [];
  let leftAt = 0;
  let rightAt = 0;
  let current: Run | null = null;
  for (const op of ops) {
    if (op.type === "equal") {
      current = null;
      leftAt += op.count;
      rightAt += op.count;
      continue;
    }
    if (!current) {
      current = { leftAt, rightAt, removed: 0, inserted: 0 };
      runs.push(current);
    }
    if (op.type === "remove") {
      current.removed += op.count;
      leftAt += op.count;
    } else {
      current.inserted += op.count;
      rightAt += op.count;
    }
  }
  return runs;
}

function range(start: number, count: number): string {
  return `${count === 0 ? start : start + 1},${count}`;
}

/**
 * Standard unified diff (3 lines of context, `\ No newline at end of file` markers) built
 * from the same bounded line operations as `diffText`, so it stays fast on large input.
 * It reproduces `right` exactly, so no ignore options apply; CRLF and LF compare equal and
 * lines are written without their terminators. Identical input gives just the two file
 * header lines (`--- ` and `+++ `) and no `@@` hunks.
 */
export function toUnifiedPatch(
  left: string,
  right: string,
  names: { left: string; right: string } = { left: "a.json", right: "b.json" },
): string {
  const leftDoc = parseDoc(left);
  const rightDoc = parseDoc(right);
  const { ops } = lineOps(lineTokens(leftDoc, EXACT), lineTokens(rightDoc, EXACT));
  const runs = runsOf(ops);
  const leftLast = leftDoc.lines.length - 1;
  const rightLast = rightDoc.lines.length - 1;
  const out: string[] = [`--- ${names.left}`, `+++ ${names.right}`];

  const contextLine = (at: number) => {
    out.push(` ${leftDoc.lines[at]}`);
    if (at === leftLast && leftDoc.eols[at] === "") out.push(NO_NEWLINE);
  };

  let i = 0;
  while (i < runs.length) {
    let last = i;
    while (
      last + 1 < runs.length &&
      runs[last + 1].leftAt - (runs[last].leftAt + runs[last].removed) <= 2 * PATCH_CONTEXT
    ) {
      last++;
    }
    const first = runs[i];
    const tail = runs[last];
    const start = Math.max(0, first.leftAt - PATCH_CONTEXT);
    const leftEnd = Math.min(leftDoc.lines.length, tail.leftAt + tail.removed + PATCH_CONTEXT);
    const rightStart = first.rightAt - (first.leftAt - start);
    const rightEnd = tail.rightAt + tail.inserted + (leftEnd - (tail.leftAt + tail.removed));

    const header = out.length;
    out.push("");
    for (let at = start; at < first.leftAt; at++) contextLine(at);
    for (let r = i; r <= last; r++) {
      const run = runs[r];
      for (let k = 0; k < run.removed; k++) {
        const at = run.leftAt + k;
        out.push(`-${leftDoc.lines[at]}`);
        if (at === leftLast && leftDoc.eols[at] === "") out.push(NO_NEWLINE);
      }
      for (let k = 0; k < run.inserted; k++) {
        const at = run.rightAt + k;
        out.push(`+${rightDoc.lines[at]}`);
        if (at === rightLast && rightDoc.eols[at] === "") out.push(NO_NEWLINE);
      }
      const gapEnd = r < last ? runs[r + 1].leftAt : leftEnd;
      for (let at = run.leftAt + run.removed; at < gapEnd; at++) contextLine(at);
    }
    out[header] = `@@ -${range(start, leftEnd - start)} +${range(rightStart, rightEnd - rightStart)} @@`;
    i = last + 1;
  }
  return `${out.join("\n")}\n`;
}
