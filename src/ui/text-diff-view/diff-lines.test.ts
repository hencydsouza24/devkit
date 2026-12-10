import { describe, expect, it } from "vitest";
import type { CollapsedRow, DiffRow } from "@/tools/json-editor/logic/text-diff";
import {
  CLIPPED_NOTE_COLUMNS,
  MAX_CELL_CHARS,
  TAB_SIZE,
  clipChunks,
  displayColumns,
  maxLineChars,
  toViewLines,
} from "./diff-lines";

const equal = (left: number, right: number, text = "same"): DiffRow => ({
  kind: "equal",
  left: { line: left, chunks: [{ value: text, type: "equal" }] },
  right: { line: right, chunks: [{ value: text, type: "equal" }] },
  hunkId: null,
});
const modify: DiffRow = {
  kind: "modify",
  left: { line: 2, chunks: [{ value: "a", type: "equal" }, { value: "1", type: "remove" }] },
  right: { line: 2, chunks: [{ value: "a", type: "equal" }, { value: "2", type: "insert" }] },
  hunkId: 0,
};
const insert: DiffRow = {
  kind: "insert",
  left: null,
  right: { line: 3, chunks: [{ value: "new", type: "insert" }] },
  hunkId: 0,
};
const collapsed: CollapsedRow = { kind: "collapsed", count: 7, firstRowIndex: 4 };

describe("toViewLines", () => {
  it("keeps one split line per row and marks the first row of each hunk", () => {
    const lines = toViewLines([equal(1, 1), modify, insert, collapsed], "split");
    expect(lines.map((line) => line.kind)).toEqual(["split", "split", "split", "collapsed"]);
    expect(lines.map((line) => line.kind === "split" && line.firstOfHunk)).toEqual([false, true, false, false]);
  });

  it("splits a modified row into a removed and an inserted line when unified", () => {
    const lines = toViewLines([equal(1, 1), modify, insert], "unified");
    expect(lines.map((line) => line.kind === "unified" && line.side)).toEqual(["equal", "remove", "insert", "insert"]);
    const [, removed, inserted] = lines;
    expect(removed).toMatchObject({ leftLine: 2, rightLine: null, firstOfHunk: true, hunkId: 0 });
    expect(inserted).toMatchObject({ leftLine: null, rightLine: 2, firstOfHunk: false, hunkId: 0 });
    expect(lines[0]).toMatchObject({ leftLine: 1, rightLine: 1, hunkId: null });
  });

  it("gives every line a distinct key", () => {
    const lines = toViewLines([equal(1, 1), modify, insert, collapsed], "unified");
    expect(new Set(lines.map((line) => line.key)).size).toBe(lines.length);
  });
});

describe("clipChunks", () => {
  it("leaves short content alone", () => {
    const chunks = [{ value: "abc", type: "equal" as const }];
    expect(clipChunks(chunks, 10)).toEqual({ chunks, hidden: 0 });
  });

  it("cuts across chunks and reports how many characters are hidden", () => {
    const chunks = [
      { value: "abcd", type: "equal" as const },
      { value: "efgh", type: "insert" as const },
      { value: "ijkl", type: "equal" as const },
    ];
    expect(clipChunks(chunks, 6)).toEqual({
      chunks: [
        { value: "abcd", type: "equal" },
        { value: "ef", type: "insert" },
      ],
      hidden: 6,
    });
  });

  it("bounds a 5 MB line to the cell limit", () => {
    const clipped = clipChunks([{ value: "x".repeat(5_000_000), type: "remove" }], MAX_CELL_CHARS);
    expect(clipped.chunks[0]?.value).toHaveLength(MAX_CELL_CHARS);
    expect(clipped.hidden).toBe(5_000_000 - MAX_CELL_CHARS);
  });
});

describe("maxLineChars", () => {
  it("is the longest shown line, capped at the cell limit", () => {
    const long: DiffRow = equal(1, 1, "y".repeat(MAX_CELL_CHARS * 2));
    expect(maxLineChars(toViewLines([equal(2, 2, "ab"), long], "split"))).toBe(MAX_CELL_CHARS + CLIPPED_NOTE_COLUMNS);
    expect(maxLineChars(toViewLines([equal(2, 2, "ab")], "split"))).toBe(2);
    expect(maxLineChars([])).toBe(0);
  });
});

describe("displayColumns", () => {
  const chunk = (value: string, type: "equal" | "insert" | "remove" = "equal") => ({ value, type });

  it("counts a tab as the distance to the next tab stop", () => {
    expect(TAB_SIZE).toBe(4);
    expect(displayColumns([chunk("\t\tab")])).toBe(10);
    expect(displayColumns([chunk("ab\tc")])).toBe(5);
    expect(displayColumns([chunk("abcd\t")])).toBe(8);
  });

  it("keeps the column across chunks", () => {
    expect(displayColumns([chunk("ab"), chunk("\t", "insert"), chunk("c", "remove")])).toBe(5);
  });

  it("measures an unclipped line by its length", () => {
    expect(displayColumns([chunk("hello")])).toBe(5);
    expect(displayColumns([])).toBe(0);
  });
});

describe("maxLineChars with tabs", () => {
  it("sizes a tab-indented line by its expanded width", () => {
    const indented = equal(1, 1, "\t\t\t\tx");
    expect(maxLineChars(toViewLines([indented], "split"))).toBe(4 * TAB_SIZE + 1);
    expect(maxLineChars(toViewLines([indented], "unified"))).toBe(4 * TAB_SIZE + 1);
  });
});
