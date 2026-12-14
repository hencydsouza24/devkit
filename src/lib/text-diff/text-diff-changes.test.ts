import { describe, expect, it } from "vitest";
import { textChanges } from "./text-diff-changes";

const options = { ignoreWhitespace: false, ignoreCase: false, precision: "word" } as const;

/** Applying every change to `a` must give `b`. */
function apply(a: string, b: string) {
  let out = "";
  let at = 0;
  for (const c of textChanges(a, b, options)) {
    out += a.slice(at, c.fromA) + b.slice(c.fromB, c.toB);
    at = c.toA;
  }
  return out + a.slice(at);
}

describe("textChanges", () => {
  it.each([
    ["a\nb\nc", "a\nB\nc"],
    ["a\nc", "a\nb\nc"],
    ["a\nb\nc", "a\nc"],
    ["a", "a\nb"],
    ["a\nb", "a"],
    ["", "a\nb"],
    ["a\nb", ""],
    ["a\n", "a"],
    ["b", "a\nb"],
    ["x\ny", "p q\nr\ns"],
  ])("turns %j into %j", (a, b) => {
    expect(apply(a, b)).toBe(b);
  });

  it("reports nothing for an indentation-only edit when whitespace is ignored", () => {
    expect(textChanges('  "a": 1', '"a": 1', { ...options, ignoreWhitespace: true })).toEqual([]);
  });
});
