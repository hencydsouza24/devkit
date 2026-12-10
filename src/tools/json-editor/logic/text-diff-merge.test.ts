import { describe, expect, it } from "vitest";
import { diffText, mergeHunk, type Hunk, type TextDiffOptions } from "./text-diff";

const PLAIN: TextDiffOptions = { ignoreWhitespace: false, ignoreCase: false, precision: "word" };

function linesOf(text: string): string[] {
  return text.split(/\r\n|\n/);
}

function numbered(count: number, prefix = "line"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`);
}

describe("mergeHunk: line endings outside the hunk", () => {
  it("leaves untouched mixed endings byte-identical around the merged hunk", () => {
    const left = "p\nq\nb\nr\ns";
    const right = "p\r\nq\nX\r\nr\r\ns\n";
    const merged = mergeHunk(left, right, diffText(left, right, PLAIN).hunks[0], "toRight");
    expect(merged.right.startsWith("p\r\nq\n")).toBe(true);
    expect(merged.right.endsWith("\r\nr\r\ns\n")).toBe(true);
  });

  it("only the written line takes the destination majority; every other terminator stays as it was", () => {
    const left = "a\nb\nc\nd\ne\nf";
    const right = "a\r\nb\nc\r\nZ\ne\r\nf";
    const hunk = diffText(left, right, PLAIN).hunks[0];
    expect(mergeHunk(left, right, hunk, "toRight").right).toBe("a\r\nb\nc\r\nd\r\ne\r\nf");
    expect(mergeHunk(left, right, hunk, "toLeft").left).toBe("a\nb\nc\nZ\ne\nf");
  });

  it("written lines take the destination's majority ending, ties go to LF", () => {
    const left = "a\nb1\nb2\nc\n";
    const crlfMajority = "a\r\nX\r\nc\n";
    const hunk = diffText(left, crlfMajority, PLAIN).hunks[0];
    expect(mergeHunk(left, crlfMajority, hunk, "toRight").right).toBe("a\r\nb1\r\nb2\r\nc\n");
    const tie = "a\r\nX\nc";
    const tieHunks = diffText(left, tie, PLAIN).hunks;
    const tied = mergeHunk(left, tie, tieHunks[0], "toRight").right;
    expect(tied.startsWith("a\r\nb1\nb2\n")).toBe(true);
  });

  it("a final line without a terminator keeps none when the merge is elsewhere", () => {
    const left = "a\nZ\nb";
    const right = "a\nQ\nb";
    const merged = mergeHunk(left, right, diffText(left, right, PLAIN).hunks[0], "toRight");
    expect(merged.right).toBe("a\nZ\nb");
  });

  it("a written block at the tail takes over the source's final-newline state", () => {
    const left = "a\nb\n";
    const right = "a\nX";
    const hunk = diffText(left, right, PLAIN).hunks[0];
    expect(mergeHunk(left, right, hunk, "toRight").right).toBe("a\nb\n");
    expect(mergeHunk(left, right, hunk, "toLeft").left).toBe("a\nX");
  });

  it("a written tail line gets the destination majority ending when the source ends with a newline", () => {
    const left = "a\nb\n";
    const right = "a\r\nX\r\nY";
    const hunk = diffText(left, right, PLAIN).hunks[0];
    expect(mergeHunk(left, right, hunk, "toRight").right).toBe("a\r\nb\r\n");
  });
});

describe("mergeHunk: large hunks", () => {
  it("merging a 200,000-line hunk (empty side versus full side) does not throw and is correct", () => {
    const lines = numbered(200_000);
    const full = `${lines.join("\n")}\n`;
    const { hunks } = diffText("", full, PLAIN);
    expect(hunks).toEqual([{ id: 0, leftStart: 0, leftCount: 0, rightStart: 0, rightCount: 200_000 }]);
    const toLeft = mergeHunk("", full, hunks[0], "toLeft");
    expect(toLeft.left).toBe(full);
    expect(toLeft.right).toBe(full);
    const toRight = mergeHunk("", full, hunks[0], "toRight");
    expect(toRight.right).toBe("");
    expect(toRight.left).toBe("");
  });

  it("merging a 200,000-line hunk into a non-empty destination keeps the surrounding lines", () => {
    const body = numbered(200_000).join("\n");
    const left = `top\n${body}\nbottom`;
    const right = "top\nbottom";
    const { hunks } = diffText(left, right, PLAIN);
    expect(hunks).toHaveLength(1);
    expect(mergeHunk(left, right, hunks[0], "toRight").right).toBe(left);
  });
});

describe("mergeHunk: validation", () => {
  const left = "a\nb\nc";
  const right = "a\nX\nc";
  const good: Hunk = { id: 0, leftStart: 1, leftCount: 1, rightStart: 1, rightCount: 1 };

  function expectRange(hunk: Hunk, texts: { left: string; right: string } = { left, right }) {
    const before = { ...texts };
    for (const direction of ["toLeft", "toRight"] as const) {
      expect(() => mergeHunk(texts.left, texts.right, hunk, direction)).toThrow(RangeError);
      expect(() => mergeHunk(texts.left, texts.right, hunk, direction)).toThrow(
        "Hunk is out of range for the given texts: re-run the diff",
      );
    }
    expect(texts).toEqual(before);
  }

  it("accepts a valid hunk", () => {
    expect(mergeHunk(left, right, good, "toRight").right).toBe(left);
  });

  it("rejects a negative start", () => {
    expectRange({ ...good, leftStart: -1 });
    expectRange({ ...good, rightStart: -1 });
  });

  it("rejects a range that runs past the end of either text", () => {
    expectRange({ ...good, leftStart: 2, leftCount: 2 });
    expectRange({ ...good, rightStart: 3, rightCount: 1 });
    expectRange({ ...good, rightStart: 0, rightCount: 4 });
  });

  it("rejects negative or fractional counts and starts", () => {
    expectRange({ ...good, leftCount: -1 });
    expectRange({ ...good, rightCount: 0.5 });
    expectRange({ ...good, leftStart: 0.5 });
    expectRange({ ...good, rightStart: Number.NaN });
  });

  it("rejects a stale hunk from a longer document applied to a shorter one", () => {
    const longLeft = numbered(10).join("\n");
    const longRight = numbered(10).map((line, i) => (i === 8 ? "changed" : line)).join("\n");
    const hunk = diffText(longLeft, longRight, PLAIN).hunks[0];
    expectRange(hunk, { left: "one\ntwo", right: "one\n2" });
    expectRange(hunk, { left: longLeft, right: "short" });
  });
});

describe("mergeHunk: round trip", () => {
  const fixtures: [string, string][] = [
    ["", "a\nb\nc\n"],
    ["a\nb\nc\n", ""],
    ["a\nb", "a\nb\n"],
    ["a\nb\n", "a\nb"],
    ["x\na\nb", "a\nb\ny"],
    ["start\nm\nend", "new\nm\nend"],
    ["a\r\nb\nc\r\n", "a\nB\nc\nd"],
    ["a\r\nb\r\nc", "a\nb\nc"],
    ["1\n2\n3\n4\n5\n6\n7\n8\n9", "1\nTWO\n3\n4\nFIVE\n6\n7\n8\nNINE\nTEN"],
    ["same", "same"],
    ["\n\n", "\n"],
    ["a\n\nb\n", "a\nb\n\n\n"],
  ];

  function mergeAll(left: string, right: string, direction: "toLeft" | "toRight") {
    let current = { left, right };
    for (let guard = 0; guard < 100; guard++) {
      const { hunks } = diffText(current.left, current.right, PLAIN);
      if (hunks.length === 0) return current;
      current = mergeHunk(current.left, current.right, hunks[0], direction);
    }
    throw new Error("merging did not converge");
  }

  it.each(fixtures)("merging every hunk toRight equalises %j and %j and loses no line", (left, right) => {
    const merged = mergeAll(left, right, "toRight");
    expect(diffText(merged.left, merged.right, PLAIN).hunks).toEqual([]);
    expect(merged.left).toBe(left);
    expect(linesOf(merged.right)).toEqual(linesOf(left));
  });

  it.each(fixtures)("merging every hunk toLeft equalises %j and %j and loses no line", (left, right) => {
    const merged = mergeAll(left, right, "toLeft");
    expect(diffText(merged.left, merged.right, PLAIN).hunks).toEqual([]);
    expect(merged.right).toBe(right);
    expect(linesOf(merged.left)).toEqual(linesOf(right));
  });

  it("alternating directions still converges to equal texts", () => {
    let current = { left: "a\nb\nc\nd\ne\nf", right: "a\nB\nc\nD\ne\nF" };
    for (let i = 0; i < 10; i++) {
      const { hunks } = diffText(current.left, current.right, PLAIN);
      if (hunks.length === 0) break;
      current = mergeHunk(current.left, current.right, hunks[0], i % 2 === 0 ? "toRight" : "toLeft");
    }
    expect(diffText(current.left, current.right, PLAIN).hunks).toEqual([]);
  });
});
