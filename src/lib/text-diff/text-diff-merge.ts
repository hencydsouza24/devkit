import { hasFinalEol, joinDoc, majorityEol, parseDoc, type Doc } from "./text-diff-doc";
import type { CollapsedRow, DiffRow, Hunk } from "./text-diff-types";

const STALE_HUNK = "Hunk is out of range for the given texts: re-run the diff";

function assertInRange(start: number, count: number, length: number): void {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(count) ||
    start < 0 ||
    count < 0 ||
    start + count > length
  ) {
    throw new RangeError(STALE_HUNK);
  }
}

/**
 * Copies one hunk across: `toRight` replaces the hunk's right lines with its left lines,
 * `toLeft` is the mirror. Only the destination changes. Destination lines outside the hunk
 * keep their own line terminators; lines written in take the destination's majority style
 * (ties to LF). A hunk at the end of the destination also takes the source's final-newline
 * state (lines after a hunk are equal, so both sides end together). A hunk that does not
 * fit both texts throws a RangeError rather than being clamped.
 */
export function mergeHunk(
  left: string,
  right: string,
  hunk: Hunk,
  direction: "toLeft" | "toRight",
): { left: string; right: string } {
  const leftDoc = parseDoc(left);
  const rightDoc = parseDoc(right);
  assertInRange(hunk.leftStart, hunk.leftCount, leftDoc.lines.length);
  assertInRange(hunk.rightStart, hunk.rightCount, rightDoc.lines.length);

  const toRight = direction === "toRight";
  const source = toRight ? leftDoc : rightDoc;
  const dest = toRight ? rightDoc : leftDoc;
  const sourceStart = toRight ? hunk.leftStart : hunk.rightStart;
  const sourceCount = toRight ? hunk.leftCount : hunk.rightCount;
  const destStart = toRight ? hunk.rightStart : hunk.leftStart;
  const destEnd = destStart + (toRight ? hunk.rightCount : hunk.leftCount);

  const eol = majorityEol(dest);
  const written = source.lines.slice(sourceStart, sourceStart + sourceCount);
  const merged: Doc = {
    lines: dest.lines.slice(0, destStart).concat(written, dest.lines.slice(destEnd)),
    eols: dest.eols
      .slice(0, destStart)
      .concat(new Array<string>(written.length).fill(eol), dest.eols.slice(destEnd)),
  };
  if (destEnd === dest.lines.length && merged.lines.length > 0) {
    const last = merged.lines.length - 1;
    merged.eols[last] = hasFinalEol(source) ? merged.eols[last] || eol : "";
  }
  const text = joinDoc(merged);
  return toRight ? { left, right: text } : { left: text, right };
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
