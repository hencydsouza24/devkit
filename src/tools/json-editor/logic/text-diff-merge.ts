import { detectEol, joinDoc, parseDoc } from "./text-diff-doc";
import type { CollapsedRow, DiffRow, Hunk } from "./text-diff-types";

/**
 * Copies one hunk across: `toRight` replaces the hunk's right lines with its left lines,
 * `toLeft` is the mirror. Only the destination changes, and it is written in its own
 * line-ending style. A hunk at the end of the destination also takes the source's
 * final-newline state (lines after a hunk are equal, so both sides end together).
 */
export function mergeHunk(
  left: string,
  right: string,
  hunk: Hunk,
  direction: "toLeft" | "toRight",
): { left: string; right: string } {
  const toRight = direction === "toRight";
  const source = parseDoc(toRight ? left : right);
  const destText = toRight ? right : left;
  const dest = parseDoc(destText);
  const sourceStart = toRight ? hunk.leftStart : hunk.rightStart;
  const sourceCount = toRight ? hunk.leftCount : hunk.rightCount;
  const destStart = toRight ? hunk.rightStart : hunk.leftStart;
  const destCount = toRight ? hunk.rightCount : hunk.leftCount;

  const atTail = destStart + destCount === dest.lines.length;
  const lines = dest.lines.slice();
  lines.splice(destStart, destCount, ...source.lines.slice(sourceStart, sourceStart + sourceCount));
  const merged = joinDoc(
    { lines, finalEol: atTail ? source.finalEol : dest.finalEol },
    detectEol(destText),
  );
  return toRight ? { left, right: merged } : { left: merged, right };
}

/**
 * Keeps `context` equal rows next to each change and folds longer equal runs into one
 * collapsed row. A run is only folded when something would be hidden.
 */
export function collapseUnchanged(rows: DiffRow[], context: number): (DiffRow | CollapsedRow)[] {
  const result: (DiffRow | CollapsedRow)[] = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].kind !== "equal") {
      result.push(rows[i]);
      i++;
      continue;
    }
    let end = i;
    while (end < rows.length && rows[end].kind === "equal") end++;
    const length = end - i;
    const wholeDocument = i === 0 && end === rows.length;
    const keepBefore = i === 0 ? 0 : context;
    const keepAfter = end === rows.length ? 0 : context;
    const hidden = length - keepBefore - keepAfter;
    const fold = wholeDocument ? length >= 2 * context + 1 : hidden >= 1;
    if (!fold) {
      for (let k = i; k < end; k++) result.push(rows[k]);
    } else {
      for (let k = i; k < i + keepBefore; k++) result.push(rows[k]);
      result.push({ kind: "collapsed", count: hidden, firstRowIndex: i + keepBefore });
      for (let k = end - keepAfter; k < end; k++) result.push(rows[k]);
    }
    i = end;
  }
  return result;
}
