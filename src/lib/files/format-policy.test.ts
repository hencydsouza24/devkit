import { describe, expect, it } from "vitest";
import {
  DEFAULT_SAVE_STYLE,
  describeSave,
  detectIndent,
  detectSaveStyle,
  encodeForWrite,
  resolveSaveLayout,
  type SaveStyle,
} from "@/lib/files/format-policy";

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

describe("detectIndent: indents of 1 to 8 spaces", () => {
  it.each([1, 2, 3, 4, 8])("keeps %i spaces", (n) => {
    expect(detectIndent(`{\n${" ".repeat(n)}"a": 1\n}`)).toBe(n);
  });

  it("falls back to 2 beyond 8 spaces", () => {
    expect(detectIndent(`{\n${" ".repeat(9)}"a": 1\n}`)).toBe(2);
  });
});

describe("detectSaveStyle", () => {
  it("reads indent, LF and a trailing newline", () => {
    expect(detectSaveStyle('{\n    "a": 1\n}\n')).toEqual({
      indent: 4,
      eol: "\n",
      trailingNewline: true,
      hadBom: false,
    });
  });

  it("reads tabs and no trailing newline", () => {
    expect(detectSaveStyle('{\n\t"a": 1\n}')).toMatchObject({
      indent: "\t",
      trailingNewline: false,
    });
  });

  it("reads 3-space indent", () => {
    expect(detectSaveStyle('{\n   "a": 1\n}').indent).toBe(3);
  });

  it("treats a single line as minified, with or without a trailing newline", () => {
    expect(detectSaveStyle('{"a":1}')).toMatchObject({ indent: null, trailingNewline: false });
    expect(detectSaveStyle('{"a":1}\n')).toMatchObject({ indent: null, trailingNewline: true });
    expect(detectSaveStyle('{"a":1}\r\n')).toMatchObject({ indent: null, eol: "\r\n" });
  });

  it("reads CRLF", () => {
    expect(detectSaveStyle('{\r\n  "a": 1\r\n}\r\n')).toMatchObject({
      indent: 2,
      eol: "\r\n",
      trailingNewline: true,
    });
  });

  it("lets the majority line ending win and ties go to LF", () => {
    expect(detectSaveStyle('[\r\n  1,\r\n  2,\n  3\r\n]').eol).toBe("\r\n");
    expect(detectSaveStyle('[\n  1,\n  2,\r\n  3\r\n]').eol).toBe("\n");
    expect(detectSaveStyle('[\r\n  1,\n  2\n]').eol).toBe("\n");
    expect(detectSaveStyle('[\r\n  1,\n  2\r\n]').eol).toBe("\r\n");
  });

  it("carries the BOM flag", () => {
    expect(detectSaveStyle('{"a":1}', true).hadBom).toBe(true);
  });

  it("falls back to 2 spaces for a multi-line document without indentation", () => {
    expect(detectSaveStyle('[\n1,\n2\n]').indent).toBe(2);
  });

  it("describes an empty document as minified LF without trailing newline", () => {
    expect(detectSaveStyle("")).toEqual({
      indent: null,
      eol: "\n",
      trailingNewline: false,
      hadBom: false,
    });
  });
});

describe("resolveSaveLayout and describeSave", () => {
  const crlf: SaveStyle = { indent: 4, eol: "\r\n", trailingNewline: false, hadBom: true };

  it("keep reproduces the style", () => {
    expect(resolveSaveLayout("keep", crlf)).toEqual({
      indent: 4,
      eol: "\r\n",
      trailingNewline: false,
    });
    expect(describeSave("keep", crlf)).toBe(
      "Save will write: 4-space indent, CRLF, no trailing newline, BOM",
    );
  });

  it("formatted is 2 spaces and LF, compact is minified", () => {
    expect(describeSave("formatted", crlf)).toBe(
      "Save will write: 2-space indent, LF, no trailing newline, BOM",
    );
    expect(describeSave("compact", crlf)).toBe(
      "Save will write: minified, CRLF, no trailing newline, BOM",
    );
  });

  it("describes the default style and tabs", () => {
    expect(describeSave("keep", DEFAULT_SAVE_STYLE)).toBe(
      "Save will write: 2-space indent, LF, trailing newline",
    );
    expect(describeSave("keep", { ...DEFAULT_SAVE_STYLE, indent: "\t" })).toBe(
      "Save will write: tab indent, LF, trailing newline",
    );
    expect(describeSave("keep", { ...DEFAULT_SAVE_STYLE, indent: null })).toBe(
      "Save will write: minified, LF, trailing newline",
    );
  });
});

describe("encodeForWrite", () => {
  it("prefixes the UTF-8 BOM only when asked", () => {
    expect([...encodeForWrite("é", false)]).toEqual([0xc3, 0xa9]);
    expect([...encodeForWrite("é", true)]).toEqual([0xef, 0xbb, 0xbf, 0xc3, 0xa9]);
  });
});
