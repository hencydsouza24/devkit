import { describe, expect, it } from "vitest";
import {
  collapseUnchanged,
  diffText,
  mergeHunk,
  toUnifiedPatch,
  type DiffRow,
  type TextDiffOptions,
} from "./text-diff";

const PLAIN: TextDiffOptions = { ignoreWhitespace: false, ignoreCase: false, precision: "word" };

function opts(overrides: Partial<TextDiffOptions> = {}): TextDiffOptions {
  return { ...PLAIN, ...overrides };
}

function numbered(count: number, prefix = "line"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`);
}

function equalRows(count: number): DiffRow[] {
  return Array.from({ length: count }, (_, i) => ({
    kind: "equal" as const,
    left: { line: i + 1, chunks: [{ value: `l${i}`, type: "equal" as const }] },
    right: { line: i + 1, chunks: [{ value: `l${i}`, type: "equal" as const }] },
    hunkId: null,
  }));
}

function changeRow(): DiffRow {
  return {
    kind: "modify",
    left: { line: 1, chunks: [{ value: "a", type: "remove" }] },
    right: { line: 1, chunks: [{ value: "b", type: "insert" }] },
    hunkId: 0,
  };
}

describe("diffText: identical and basic edits", () => {
  it("identical texts give no hunks and all-equal rows", () => {
    const result = diffText("a\nb\nc\n", "a\nb\nc\n", PLAIN);
    expect(result.hunks).toEqual([]);
    expect(result.rows).toHaveLength(3);
    expect(result.rows.every((row) => row.kind === "equal" && row.hunkId === null)).toBe(true);
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 0 });
    expect(result.inlineApproximate).toBe(false);
    expect(result.lineDiffApproximate).toBe(false);
  });

  it("two empty texts give no rows", () => {
    const result = diffText("", "", PLAIN);
    expect(result.rows).toEqual([]);
    expect(result.hunks).toEqual([]);
  });

  it("one changed line gives one modify row whose chunks mark only the changed word", () => {
    const result = diffText("one\nthe quick brown fox\nthree", "one\nthe quick red fox\nthree", PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual(["equal", "modify", "equal"]);
    const row = result.rows[1];
    expect(row.hunkId).toBe(0);
    expect(row.left).toEqual({
      line: 2,
      chunks: [
        { value: "the quick ", type: "equal" },
        { value: "brown", type: "remove" },
        { value: " fox", type: "equal" },
      ],
    });
    expect(row.right).toEqual({
      line: 2,
      chunks: [
        { value: "the quick ", type: "equal" },
        { value: "red", type: "insert" },
        { value: " fox", type: "equal" },
      ],
    });
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 1 });
  });

  it("precision char marks only the changed characters", () => {
    const result = diffText("cat", "cut", opts({ precision: "char" }));
    const row = result.rows[0];
    expect(row.kind).toBe("modify");
    expect(row.left?.chunks).toEqual([
      { value: "c", type: "equal" },
      { value: "a", type: "remove" },
      { value: "t", type: "equal" },
    ]);
    expect(row.right?.chunks).toEqual([
      { value: "c", type: "equal" },
      { value: "u", type: "insert" },
      { value: "t", type: "equal" },
    ]);
  });

  it("precision word marks the whole word where char precision marks one letter", () => {
    const result = diffText("cat", "cut", opts({ precision: "word" }));
    expect(result.rows[0].left?.chunks).toEqual([{ value: "cat", type: "remove" }]);
    expect(result.rows[0].right?.chunks).toEqual([{ value: "cut", type: "insert" }]);
  });

  it("inserting one line in the middle gives one insert row with no cascade", () => {
    const left = ["a", "b", "c", "d"].join("\n");
    const right = ["a", "b", "NEW", "c", "d"].join("\n");
    const result = diffText(left, right, PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual([
      "equal",
      "equal",
      "insert",
      "equal",
      "equal",
    ]);
    const insert = result.rows[2];
    expect(insert.left).toBeNull();
    expect(insert.right).toEqual({ line: 3, chunks: [{ value: "NEW", type: "insert" }] });
    expect(result.rows[3].left?.line).toBe(3);
    expect(result.rows[3].right?.line).toBe(4);
    expect(result.rows[4].left?.line).toBe(4);
    expect(result.rows[4].right?.line).toBe(5);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 2, leftCount: 0, rightStart: 2, rightCount: 1 },
    ]);
    expect(result.counts).toEqual({ added: 1, removed: 0, changed: 0 });
  });

  it("deleting a line gives one remove row", () => {
    const result = diffText("a\nb\nc\nd", "a\nc\nd", PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual(["equal", "remove", "equal", "equal"]);
    const removed = result.rows[1];
    expect(removed.right).toBeNull();
    expect(removed.left).toEqual({ line: 2, chunks: [{ value: "b", type: "remove" }] });
    expect(result.rows[2].left?.line).toBe(3);
    expect(result.rows[2].right?.line).toBe(2);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 1, leftCount: 1, rightStart: 1, rightCount: 0 },
    ]);
    expect(result.counts).toEqual({ added: 0, removed: 1, changed: 0 });
  });

  it("pairs removed and inserted lines from the top and leaves the remainder plain", () => {
    const result = diffText("a\nx1\nx2\nx3\nz", "a\ny1\nz", PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual([
      "equal",
      "modify",
      "remove",
      "remove",
      "equal",
    ]);
    expect(result.rows[1].left?.line).toBe(2);
    expect(result.rows[1].right?.line).toBe(2);
    expect(result.rows[2].left?.line).toBe(3);
    expect(result.rows[3].left?.line).toBe(4);
    expect(result.rows.slice(1, 4).every((row) => row.hunkId === 0)).toBe(true);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 1, leftCount: 3, rightStart: 1, rightCount: 1 },
    ]);
    expect(result.counts).toEqual({ added: 0, removed: 2, changed: 1 });

    const more = diffText("a\nx1\nz", "a\ny1\ny2\ny3\nz", PLAIN);
    expect(more.rows.map((row) => row.kind)).toEqual([
      "equal",
      "modify",
      "insert",
      "insert",
      "equal",
    ]);
    expect(more.counts).toEqual({ added: 2, removed: 0, changed: 1 });
  });

  it("two separate edits give two hunks with ids 0 and 1", () => {
    const result = diffText("a\nb\nc\nd\ne", "a\nB\nc\nd\nE", PLAIN);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 1, leftCount: 1, rightStart: 1, rightCount: 1 },
      { id: 1, leftStart: 4, leftCount: 1, rightStart: 4, rightCount: 1 },
    ]);
    expect(result.rows.map((row) => row.hunkId)).toEqual([null, 0, null, null, 1]);
  });

  it("detects the same line moved far away as one removal and one insertion", () => {
    const left = `${["a", "b", "c", "d", "e", "f"].join("\n")}\n`;
    const right = `${["a", "c", "d", "e", "f", "b"].join("\n")}\n`;
    const result = diffText(left, right, PLAIN);
    expect(result.hunks).toHaveLength(2);
    expect(result.counts).toEqual({ added: 1, removed: 1, changed: 0 });
  });
});

describe("diffText: options", () => {
  it("indentation-only change is a modify without ignoreWhitespace", () => {
    const result = diffText("{\n  \"a\": 1\n}", "{\n    \"a\": 1\n}", PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual(["equal", "modify", "equal"]);
    expect(result.hunks).toHaveLength(1);
  });

  it("indentation-only change is all-equal with ignoreWhitespace", () => {
    const result = diffText(
      "{\n  \"a\": 1\n}",
      "{\n    \"a\": 1\n}",
      opts({ ignoreWhitespace: true }),
    );
    expect(result.rows.every((row) => row.kind === "equal")).toBe(true);
    expect(result.hunks).toEqual([]);
  });

  it("ignoreWhitespace also ignores differences within a line and trailing spaces", () => {
    const result = diffText("a  b   c\nx", "a b c  \nx", opts({ ignoreWhitespace: true }));
    expect(result.hunks).toEqual([]);
  });

  it("ignoreWhitespace still reports real content changes", () => {
    const result = diffText("a b\nx", "a c\nx", opts({ ignoreWhitespace: true }));
    expect(result.hunks).toHaveLength(1);
  });

  it("equal rows keep each side's original text when whitespace is ignored", () => {
    const result = diffText("  a", "a  ", opts({ ignoreWhitespace: true }));
    expect(result.rows[0].kind).toBe("equal");
    expect(result.rows[0].left?.chunks).toEqual([{ value: "  a", type: "equal" }]);
    expect(result.rows[0].right?.chunks).toEqual([{ value: "a  ", type: "equal" }]);
  });

  it("case-only change is a modify without ignoreCase", () => {
    const result = diffText("Hello", "hello", PLAIN);
    expect(result.rows[0].kind).toBe("modify");
  });

  it("case-only change is equal with ignoreCase and equal rows keep the original text", () => {
    const result = diffText("Hello\nWorld", "hello\nWORLD", opts({ ignoreCase: true }));
    expect(result.hunks).toEqual([]);
    expect(result.rows[0].left?.chunks).toEqual([{ value: "Hello", type: "equal" }]);
    expect(result.rows[0].right?.chunks).toEqual([{ value: "hello", type: "equal" }]);
  });

  it("ignoreCase applies inside a changed line too", () => {
    const result = diffText("Hello big world", "hello small world", opts({ ignoreCase: true }));
    const row = result.rows[0];
    expect(row.kind).toBe("modify");
    expect(row.left?.chunks).toEqual([
      { value: "Hello ", type: "equal" },
      { value: "big", type: "remove" },
      { value: " world", type: "equal" },
    ]);
    expect(row.right?.chunks).toEqual([
      { value: "hello ", type: "equal" },
      { value: "small", type: "insert" },
      { value: " world", type: "equal" },
    ]);
  });
});

describe("diffText: line endings", () => {
  it("CRLF text versus LF text is equal", () => {
    const result = diffText("a\r\nb\r\nc\r\n", "a\nb\nc\n", PLAIN);
    expect(result.hunks).toEqual([]);
    expect(result.rows.every((row) => row.kind === "equal")).toBe(true);
    expect(result.rows[0].left?.chunks).toEqual([{ value: "a", type: "equal" }]);
  });

  it("mixed line endings inside one document compare equal to LF", () => {
    expect(diffText("a\r\nb\nc", "a\nb\nc", PLAIN).hunks).toEqual([]);
  });

  it("a difference that is only the final newline is reported as a modify of the last line", () => {
    const result = diffText("a\nb\n", "a\nb", PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual(["equal", "modify"]);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 1, leftCount: 1, rightStart: 1, rightCount: 1 },
    ]);
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 1 });
  });

  it("a missing final newline on both sides is not a difference", () => {
    expect(diffText("a\nb", "a\nb", PLAIN).hunks).toEqual([]);
  });

  it("a blank line is a line", () => {
    const result = diffText("a\n\nb", "a\nb", PLAIN);
    expect(result.rows.map((row) => row.kind)).toEqual(["equal", "remove", "equal"]);
    expect(result.rows[1].left).toEqual({ line: 2, chunks: [{ value: "", type: "remove" }] });
  });
});

describe("diffText: limits", () => {
  it("a 200,000-character single line differing in the middle completes and is approximate", () => {
    const half = 100_000;
    const left = `${"a".repeat(half)}X${"b".repeat(half - 1)}`;
    const right = `${"a".repeat(half)}Y${"b".repeat(half - 1)}`;
    const result = diffText(left, right, PLAIN);
    expect(result.inlineApproximate).toBe(true);
    expect(result.rows).toHaveLength(1);
    const row = result.rows[0];
    expect(row.kind).toBe("modify");
    expect(row.left?.chunks).toEqual([{ value: left, type: "remove" }]);
    expect(row.right?.chunks).toEqual([{ value: right, type: "insert" }]);
    expect(result.hunks).toHaveLength(1);
  });

  it("a line just under the limit still gets inline chunks", () => {
    const filler = "a".repeat(9_000);
    const result = diffText(`${filler} X`, `${filler} Y`, PLAIN);
    expect(result.inlineApproximate).toBe(false);
    expect(result.rows[0].left?.chunks.some((chunk) => chunk.type === "equal")).toBe(true);
  });

  it("a 200,000-line pair with one changed line completes and returns one hunk", () => {
    const lines = numbered(200_000);
    const changed = lines.slice();
    changed[123_456] = "CHANGED";
    const result = diffText(lines.join("\n"), changed.join("\n"), PLAIN);
    expect(result.rows).toHaveLength(200_000);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 123_456, leftCount: 1, rightStart: 123_456, rightCount: 1 },
    ]);
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 1 });
  });

  it("a 200,000-line pair with a line inserted at the top completes with one hunk", () => {
    const lines = numbered(200_000);
    const result = diffText(lines.join("\n"), ["extra", ...lines].join("\n"), PLAIN);
    expect(result.hunks).toEqual([
      { id: 0, leftStart: 0, leftCount: 0, rightStart: 0, rightCount: 1 },
    ]);
  });

  it("many scattered edits in a large document stay line-accurate", () => {
    const lines = numbered(20_000);
    const changed = lines.slice();
    for (let i = 0; i < 20_000; i += 50) changed[i] = `edited ${i}`;
    const result = diffText(lines.join("\n"), changed.join("\n"), PLAIN);
    expect(result.hunks).toHaveLength(400);
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 400 });
  });

  it("two totally different 50,000-line documents complete with a valid diff", () => {
    const left = numbered(50_000, "left");
    const right = numbered(50_000, "right");
    const result = diffText(left.join("\n"), right.join("\n"), PLAIN);
    expect(result.rows.filter((row) => row.left !== null)).toHaveLength(50_000);
    expect(result.rows.filter((row) => row.right !== null)).toHaveLength(50_000);
    expect(result.rows.every((row) => row.kind !== "equal")).toBe(true);
    expect(result.hunks).toHaveLength(1);
    expect(result.lineDiffApproximate).toBe(true);
  }, 30_000);
});

describe("mergeHunk", () => {
  const left = "a\nb\nc\nd\ne";
  const right = "a\nB\nc\nd\nE";

  it("toRight on the only hunk leaves a document with zero hunks", () => {
    const result = diffText("a\nb\nc", "a\nX\nc", PLAIN);
    const merged = mergeHunk("a\nb\nc", "a\nX\nc", result.hunks[0], "toRight");
    expect(merged.left).toBe("a\nb\nc");
    expect(merged.right).toBe("a\nb\nc");
    expect(diffText(merged.left, merged.right, PLAIN).hunks).toEqual([]);
  });

  it("toRight on one of two hunks leaves exactly the other hunk", () => {
    const { hunks } = diffText(left, right, PLAIN);
    const merged = mergeHunk(left, right, hunks[0], "toRight");
    expect(merged.left).toBe(left);
    expect(merged.right).toBe("a\nb\nc\nd\nE");
    const after = diffText(merged.left, merged.right, PLAIN);
    expect(after.hunks).toEqual([
      { id: 0, leftStart: 4, leftCount: 1, rightStart: 4, rightCount: 1 },
    ]);
  });

  it("toLeft is the mirror of toRight", () => {
    const { hunks } = diffText(left, right, PLAIN);
    const merged = mergeHunk(left, right, hunks[1], "toLeft");
    expect(merged.right).toBe(right);
    expect(merged.left).toBe("a\nb\nc\nd\nE");
    const after = diffText(merged.left, merged.right, PLAIN);
    expect(after.hunks).toEqual([
      { id: 0, leftStart: 1, leftCount: 1, rightStart: 1, rightCount: 1 },
    ]);
    const single = mergeHunk("a\nb", "a\nX", diffText("a\nb", "a\nX", PLAIN).hunks[0], "toLeft");
    expect(single).toEqual({ left: "a\nX", right: "a\nX" });
  });

  it("merging an insert-only hunk toLeft inserts the lines on the left", () => {
    const l = "a\nb";
    const r = "a\nNEW1\nNEW2\nb";
    const { hunks } = diffText(l, r, PLAIN);
    expect(mergeHunk(l, r, hunks[0], "toLeft")).toEqual({ left: r, right: r });
  });

  it("merging an insert-only hunk toRight removes the lines on the right", () => {
    const l = "a\nb";
    const r = "a\nNEW\nb";
    const { hunks } = diffText(l, r, PLAIN);
    expect(mergeHunk(l, r, hunks[0], "toRight")).toEqual({ left: l, right: l });
  });

  it("merging a remove-only hunk toRight inserts the lines on the right", () => {
    const l = "a\nGONE\nb";
    const r = "a\nb";
    const { hunks } = diffText(l, r, PLAIN);
    expect(mergeHunk(l, r, hunks[0], "toRight")).toEqual({ left: l, right: l });
  });

  it("merging an unequal-size hunk copies every line of the hunk", () => {
    const l = "a\nx1\nx2\nx3\nz";
    const r = "a\ny1\nz";
    const { hunks } = diffText(l, r, PLAIN);
    expect(mergeHunk(l, r, hunks[0], "toRight").right).toBe(l);
    expect(mergeHunk(l, r, hunks[0], "toLeft").left).toBe(r);
  });

  it("writes the destination's CRLF style when merging into a CRLF document", () => {
    const l = "a\nb\nc\n";
    const r = "a\r\nX\r\nc\r\n";
    const { hunks } = diffText(l, r, PLAIN);
    const merged = mergeHunk(l, r, hunks[0], "toRight");
    expect(merged.right).toBe("a\r\nb\r\nc\r\n");
    expect(merged.left).toBe(l);
    expect(diffText(merged.left, merged.right, PLAIN).hunks).toEqual([]);
  });

  it("writes the destination's LF style when the source is CRLF", () => {
    const l = "a\r\nb\r\nc\r\n";
    const r = "a\nX\nc\n";
    const { hunks } = diffText(l, r, PLAIN);
    const merged = mergeHunk(l, r, hunks[0], "toRight");
    expect(merged.right).toBe("a\nb\nc\n");
    expect(merged.left).toBe(l);
  });

  it("lines written into the destination take its majority ending; untouched lines keep their own", () => {
    const l = "a\nb\nc\nd";
    const majorityCrlf = "a\r\nX\r\nc\nd";
    const merged = mergeHunk(l, majorityCrlf, diffText(l, majorityCrlf, PLAIN).hunks[0], "toRight");
    expect(merged.right).toBe("a\r\nb\r\nc\nd");
    const tie = "a\r\nX\nc\nd";
    const tied = mergeHunk(l, tie, diffText(l, tie, PLAIN).hunks[0], "toRight");
    expect(tied.right).toBe("a\r\nb\nc\nd");
  });

  it("a single-line destination uses LF", () => {
    const merged = mergeHunk("x\r\ny", "z", diffText("x\r\ny", "z", PLAIN).hunks[0], "toRight");
    expect(merged.right).toBe("x\ny");
  });

  it("merging a final-newline-only difference makes the documents equal", () => {
    const l = "a\nb\n";
    const r = "a\nb";
    const { hunks } = diffText(l, r, PLAIN);
    expect(mergeHunk(l, r, hunks[0], "toRight")).toEqual({ left: l, right: l });
    expect(mergeHunk(l, r, hunks[0], "toLeft")).toEqual({ left: r, right: r });
  });

  it("merging a change at the tail of a document keeps the final newline state of the source", () => {
    const l = "a\nb\n";
    const r = "a\n";
    const { hunks } = diffText(l, r, PLAIN);
    expect(mergeHunk(l, r, hunks[0], "toRight").right).toBe(l);
    expect(mergeHunk(l, r, hunks[0], "toLeft").left).toBe(r);
  });

  it("merging into an empty destination works", () => {
    const { hunks } = diffText("", "x\ny", PLAIN);
    expect(mergeHunk("", "x\ny", hunks[0], "toLeft")).toEqual({ left: "x\ny", right: "x\ny" });
    expect(mergeHunk("", "x\ny", hunks[0], "toRight")).toEqual({ left: "", right: "" });
  });
});

describe("toUnifiedPatch", () => {
  it("starts with --- and +++ headers and has @@ hunk headers", () => {
    const patch = toUnifiedPatch("a\nb\nc\n", "a\nX\nc\n");
    expect(patch.startsWith("--- a.json\n+++ b.json\n")).toBe(true);
    expect(patch).toMatch(/^@@ -1,3 \+1,3 @@$/m);
    expect(patch).toContain("-b");
    expect(patch).toContain("+X");
    expect(patch).toContain(" a");
  });

  it("uses the provided file names", () => {
    const patch = toUnifiedPatch("a\n", "b\n", { left: "old.json", right: "new.json" });
    expect(patch.startsWith("--- old.json\n+++ new.json\n")).toBe(true);
  });

  it("limits context to 3 lines around a change", () => {
    const lines = numbered(30);
    const changed = lines.slice();
    changed[15] = "CHANGED";
    const patch = toUnifiedPatch(`${lines.join("\n")}\n`, `${changed.join("\n")}\n`);
    expect(patch).toMatch(/^@@ -13,7 \+13,7 @@$/m);
    expect(patch).not.toContain(" line 1\n");
  });

  it("identical input gives a patch with headers and no hunks", () => {
    const patch = toUnifiedPatch("a\nb\n", "a\nb\n");
    expect(patch).toBe("--- a.json\n+++ b.json\n");
  });

  it("treats CRLF and LF as equal like the diff view does", () => {
    expect(toUnifiedPatch("a\r\nb\r\n", "a\nb\n")).not.toContain("@@");
  });
});

describe("collapseUnchanged", () => {
  it("returns an empty list for no rows", () => {
    expect(collapseUnchanged([], 3)).toEqual([]);
  });

  it("keeps 3 context rows around a change and collapses the longer equal runs", () => {
    const rows = [...equalRows(100), changeRow(), ...equalRows(100)];
    const result = collapseUnchanged(rows, 3);
    expect(result).toHaveLength(1 + 3 + 1 + 3 + 1);
    expect(result[0]).toEqual({ kind: "collapsed", count: 97, firstRowIndex: 0 });
    expect(result.slice(1, 4)).toEqual(rows.slice(97, 100));
    expect(result[4]).toBe(rows[100]);
    expect(result.slice(5, 8)).toEqual(rows.slice(101, 104));
    expect(result[8]).toEqual({ kind: "collapsed", count: 97, firstRowIndex: 104 });
  });

  it("collapses the middle run between two changes and reports where it starts", () => {
    const rows = [changeRow(), ...equalRows(100), changeRow()];
    const result = collapseUnchanged(rows, 3);
    expect(result).toHaveLength(1 + 3 + 1 + 3 + 1);
    expect(result[4]).toEqual({ kind: "collapsed", count: 94, firstRowIndex: 4 });
  });

  it("leaves short equal runs alone", () => {
    const rows = [changeRow(), ...equalRows(6), changeRow(), ...equalRows(2)];
    expect(collapseUnchanged(rows, 3)).toEqual(rows);
  });

  it("collapses a middle run only when it is longer than twice the context", () => {
    const seven = [changeRow(), ...equalRows(7), changeRow()];
    expect(collapseUnchanged(seven, 3)).toHaveLength(1 + 3 + 1 + 3 + 1);
    const six = [changeRow(), ...equalRows(6), changeRow()];
    expect(collapseUnchanged(six, 3)).toEqual(six);
  });

  it("returns all rows when the document is equal and shorter than 2*context+1", () => {
    const rows = equalRows(6);
    expect(collapseUnchanged(rows, 3)).toEqual(rows);
  });

  it("returns a single collapsed row when the whole document is equal and long", () => {
    const result = collapseUnchanged(equalRows(50), 3);
    expect(result).toEqual([{ kind: "collapsed", count: 50, firstRowIndex: 0 }]);
  });

  it("context 0 collapses every equal run completely", () => {
    const rows = [equalRows(2), [changeRow()], equalRows(2)].flat();
    expect(collapseUnchanged(rows, 0)).toEqual([
      { kind: "collapsed", count: 2, firstRowIndex: 0 },
      rows[2],
      { kind: "collapsed", count: 2, firstRowIndex: 3 },
    ]);
  });
});
