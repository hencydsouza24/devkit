import { describe, expect, it } from "vitest";
import { toUnifiedPatch } from "./text-diff";

function numbered(count: number, prefix = "line"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`);
}

/** Minimal unified-diff applier, test-local, so the round trip does not depend on jsdiff's output. */
function applyPatch(left: string, patch: string): string {
  const source = left.replace(/\r\n/g, "\n");
  const sourceLines = source === "" ? [] : source.split("\n");
  const leftNoNewline = sourceLines.length > 0 && sourceLines[sourceLines.length - 1] !== "";
  if (!leftNoNewline && sourceLines.length > 0) sourceLines.pop();

  const body = patch.split("\n");
  body.pop();
  const out: string[] = [];
  let at = 0;
  let markerOnResult = false;
  let previous = "";
  for (const line of body.slice(2)) {
    if (line.startsWith("@@")) {
      const match = /^@@ -(\d+),(\d+) \+\d+,\d+ @@$/.exec(line);
      if (!match) throw new Error(`bad header ${line}`);
      const start = Number(match[2]) === 0 ? Number(match[1]) : Number(match[1]) - 1;
      while (at < start) out.push(sourceLines[at++]);
      previous = "";
    } else if (line.startsWith("\\")) {
      if (previous === " " || previous === "+") markerOnResult = true;
    } else {
      const kind = line[0];
      const text = line.slice(1);
      if (kind === " ") {
        if (sourceLines[at] !== text) throw new Error("context mismatch");
        out.push(sourceLines[at++]);
      } else if (kind === "-") {
        if (sourceLines[at] !== text) throw new Error("removal mismatch");
        at++;
      } else {
        out.push(text);
      }
      previous = kind;
    }
  }
  const copiedTail = at < sourceLines.length;
  while (at < sourceLines.length) out.push(sourceLines[at++]);
  const noNewline = markerOnResult || (copiedTail && leftNoNewline);
  return out.length === 0 ? "" : out.join("\n") + (noNewline ? "" : "\n");
}

describe("toUnifiedPatch: structure", () => {
  it("writes a plain change with 3 context lines and exact headers", () => {
    const left = `${numbered(10).join("\n")}\n`;
    const right = left.replace("line 5\n", "CHANGED\n");
    expect(toUnifiedPatch(left, right)).toBe(
      [
        "--- a.json",
        "+++ b.json",
        "@@ -2,7 +2,7 @@",
        " line 2",
        " line 3",
        " line 4",
        "-line 5",
        "+CHANGED",
        " line 6",
        " line 7",
        " line 8",
        "",
      ].join("\n"),
    );
  });

  it("merges two changes whose context overlaps into one hunk and splits distant ones", () => {
    const left = `${numbered(40).join("\n")}\n`;
    const near = left.replace("line 10\n", "A\n").replace("line 15\n", "B\n");
    expect(toUnifiedPatch(left, near).match(/^@@/gm)).toHaveLength(1);
    const far = left.replace("line 10\n", "A\n").replace("line 30\n", "B\n");
    expect(toUnifiedPatch(left, far).match(/^@@/gm)).toHaveLength(2);
  });

  it("describes pure insertions into an empty file with a zero-length old range", () => {
    expect(toUnifiedPatch("", "a\nb\n")).toBe("--- a.json\n+++ b.json\n@@ -0,0 +1,2 @@\n+a\n+b\n");
  });

  it("marks a missing final newline on the right side", () => {
    expect(toUnifiedPatch("a\nb", "a\nb\nc")).toBe(
      [
        "--- a.json",
        "+++ b.json",
        "@@ -1,2 +1,3 @@",
        " a",
        "-b",
        "\\ No newline at end of file",
        "+b",
        "+c",
        "\\ No newline at end of file",
        "",
      ].join("\n"),
    );
  });

  it("marks a final-newline-only difference on the side that lacks it", () => {
    expect(toUnifiedPatch("a\nb\n", "a\nb")).toBe(
      "--- a.json\n+++ b.json\n@@ -1,2 +1,2 @@\n a\n-b\n+b\n\\ No newline at end of file\n",
    );
  });

  it("marks a context line at the end of a file without a final newline", () => {
    expect(toUnifiedPatch("x\na\nb", "y\na\nb")).toBe(
      "--- a.json\n+++ b.json\n@@ -1,3 +1,3 @@\n-x\n+y\n a\n b\n\\ No newline at end of file\n",
    );
  });
});

describe("toUnifiedPatch: limits", () => {
  it("a patch for 10,000 fully different lines completes", () => {
    const left = numbered(10_000, "left").join("\n");
    const right = numbered(10_000, "right").join("\n");
    const started = performance.now();
    const patch = toUnifiedPatch(left, right);
    expect(performance.now() - started).toBeLessThan(25_000); // loose: guards against minutes, survives a loaded runner
    expect(patch).toMatch(/^@@ -1,10000 \+1,10000 @@$/m);
    expect(patch.split("\n").filter((line) => line.startsWith("-left"))).toHaveLength(10_000);
    expect(patch.split("\n").filter((line) => line.startsWith("+right"))).toHaveLength(10_000);
  }, 30_000);

  it("a patch for 200,000 lines with one change completes", () => {
    const lines = numbered(200_000);
    const changed = lines.slice();
    changed[100_000] = "CHANGED";
    const patch = toUnifiedPatch(lines.join("\n"), changed.join("\n"));
    expect(patch.match(/^@@/gm)).toHaveLength(1);
    expect(patch).toContain("+CHANGED");
  });
});

describe("toUnifiedPatch: round trip", () => {
  const fixtures: [string, string][] = [
    ["", ""],
    ["", "a\n"],
    ["a\n", ""],
    ["a\nb", "a\nb\nc"],
    ["a\nb\n", "a\nb"],
    ["x\na\nb", "y\na\nb"],
    ["1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n", "1\n2\nthree\n4\n5\n6\n7\n8\n9\n10\n11\nTWELVE\n"],
    ["a\r\nb\r\nc\r\n", "a\nB\nc\n"],
  ];

  it.each(fixtures)("applying the patch for %j to %j gives the right text", (left, right) => {
    const patch = toUnifiedPatch(left, right);
    expect(applyPatch(left, patch)).toBe(right.replace(/\r\n/g, "\n"));
  });

  it("holds for 300 deterministic random document pairs", () => {
    let seed = 12345;
    const next = (bound: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % bound;
    };
    const document = () => {
      const lines = Array.from({ length: next(14) }, () => ["a", "b", "c", "", "dd"][next(5)]);
      return lines.join("\n") + (lines.length > 0 && next(2) === 0 ? "\n" : "");
    };
    for (let i = 0; i < 300; i++) {
      const left = document();
      const right = document();
      expect(applyPatch(left, toUnifiedPatch(left, right))).toBe(right);
    }
  });
});
