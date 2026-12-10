import type { Chunk, CollapsedRow, DiffRow } from "@/tools/json-editor/logic/text-diff";

/** A line longer than this is cut when drawn: a 5 MB minified line must not become a 5 MB DOM node. */
export const MAX_CELL_CHARS = 5_000;

export type DiffLayout = "split" | "unified";

export type ViewLine =
  | { kind: "collapsed"; key: string; count: number; firstRowIndex: number }
  | { kind: "split"; key: string; row: DiffRow; firstOfHunk: boolean }
  | {
      kind: "unified";
      key: string;
      side: "equal" | "remove" | "insert";
      leftLine: number | null;
      rightLine: number | null;
      chunks: Chunk[];
      hunkId: number | null;
      firstOfHunk: boolean;
    };

export function lineHunkId(line: ViewLine): number | null {
  if (line.kind === "split") return line.row.hunkId;
  return line.kind === "unified" ? line.hunkId : null;
}

type UnifiedLine = Extract<ViewLine, { kind: "unified" }>;

function unifiedLines(row: DiffRow): Omit<UnifiedLine, "firstOfHunk">[] {
  const lines: Omit<UnifiedLine, "firstOfHunk">[] = [];
  if (row.kind === "equal" && row.left && row.right) {
    lines.push({
      kind: "unified",
      key: `e${row.left.line}:${row.right.line}`,
      side: "equal",
      leftLine: row.left.line,
      rightLine: row.right.line,
      chunks: row.right.chunks,
      hunkId: null,
    });
    return lines;
  }
  if (row.left) {
    lines.push({
      kind: "unified",
      key: `r${row.left.line}`,
      side: "remove",
      leftLine: row.left.line,
      rightLine: null,
      chunks: row.left.chunks,
      hunkId: row.hunkId,
    });
  }
  if (row.right) {
    lines.push({
      kind: "unified",
      key: `i${row.right.line}`,
      side: "insert",
      leftLine: null,
      rightLine: row.right.line,
      chunks: row.right.chunks,
      hunkId: row.hunkId,
    });
  }
  return lines;
}

/** What the view draws and windows over: split keeps one line per row, unified two for a modified row. */
export function toViewLines(rows: (DiffRow | CollapsedRow)[], layout: DiffLayout): ViewLine[] {
  const lines: ViewLine[] = [];
  let previous: number | null = null;
  for (const row of rows) {
    if (row.kind === "collapsed") {
      lines.push({ kind: "collapsed", key: `c${row.firstRowIndex}`, count: row.count, firstRowIndex: row.firstRowIndex });
      previous = null;
      continue;
    }
    const drawn: ViewLine[] =
      layout === "split"
        ? [{ kind: "split", key: `s${row.left?.line ?? "-"}:${row.right?.line ?? "-"}`, row, firstOfHunk: false }]
        : unifiedLines(row).map((line) => ({ ...line, firstOfHunk: false }));
    for (const line of drawn) {
      const hunkId = lineHunkId(line);
      if (hunkId !== null && hunkId !== previous && line.kind !== "collapsed") line.firstOfHunk = true;
      previous = hunkId;
      lines.push(line);
    }
  }
  return lines;
}

export function clipChunks(chunks: Chunk[], limit: number): { chunks: Chunk[]; hidden: number } {
  const shown: Chunk[] = [];
  let used = 0;
  let hidden = 0;
  for (const chunk of chunks) {
    const room = limit - used;
    if (room >= chunk.value.length) {
      shown.push(chunk);
      used += chunk.value.length;
    } else {
      if (room > 0) shown.push({ ...chunk, value: chunk.value.slice(0, room) });
      hidden += chunk.value.length - Math.max(room, 0);
      used = limit;
    }
  }
  return { chunks: shown, hidden };
}

function length(chunks: Chunk[] | undefined): number {
  let total = 0;
  for (const chunk of chunks ?? []) total += chunk.value.length;
  return Math.min(total, MAX_CELL_CHARS);
}

/** The widest drawn line in characters: how wide the unwrapped content area has to be. */
export function maxLineChars(lines: ViewLine[]): number {
  let widest = 0;
  for (const line of lines) {
    if (line.kind === "split") {
      widest = Math.max(widest, length(line.row.left?.chunks), length(line.row.right?.chunks));
    } else if (line.kind === "unified") {
      widest = Math.max(widest, length(line.chunks));
    }
  }
  return widest;
}
