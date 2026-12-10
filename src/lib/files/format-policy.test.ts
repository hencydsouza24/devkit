import { describe, expect, it } from "vitest";
import { detectIndent } from "@/lib/files/format-policy";

describe("detectIndent", () => {
  it("detects 2 spaces", () => {
    expect(detectIndent('{\n  "a": 1\n}')).toBe(2);
  });

  it("detects 4 spaces", () => {
    expect(detectIndent('{\n    "a": 1\n}')).toBe(4);
  });

  it("detects tabs", () => {
    expect(detectIndent('{\n\t"a": 1\n}')).toBe("\t");
  });

  it("defaults to 2 for compact input", () => {
    expect(detectIndent('{"a":1,"b":[1,2]}')).toBe(2);
  });

  it("defaults to 2 for empty input", () => {
    expect(detectIndent("")).toBe(2);
  });

  it("uses the first indented line", () => {
    expect(detectIndent('{\n    "a": {\n      "b": 1\n    }\n}')).toBe(4);
  });
});
