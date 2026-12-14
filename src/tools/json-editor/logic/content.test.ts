import { describe, expect, it } from "vitest";
import { SIZE_LIMITS, byteLength, checkSize, sha256Hex } from "@/tools/json-editor/logic/content";
import { parseJson, stringifyJson } from "@/lib/json/parse";

describe("parseJson and stringifyJson", () => {
  it("round-trips big integers and trailing zeros losslessly", () => {
    const result = parseJson('{"n":12345678901234567890,"p":1.10}');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const out = stringifyJson(result.value, 2);
    expect(out).toContain("12345678901234567890");
    expect(out).toContain("1.10");
    expect(out).toContain('\n  "n"');
  });

  it("keeps the last duplicate key and lists each repeated key once", () => {
    const result = parseJson('{"a":1,"b":0,"a":2,"b":3,"a":4}');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const value = result.value as Record<string, { value: string }>;
    expect(value.a.value).toBe("4");
    expect(value.b.value).toBe("3");
    expect(result.duplicateKeys).toEqual(["a", "b"]);
  });

  it("reports no duplicate keys for clean input", () => {
    const result = parseJson('{"a":1,"b":[1,2]}');
    expect(result).toMatchObject({ ok: true, duplicateKeys: [] });
  });

  it("reports line 1 and a column of at least 1 for truncated input", () => {
    const result = parseJson('{"a":');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.line).toBe(1);
    expect(result.column).toBeGreaterThanOrEqual(1);
    expect(result.message.length).toBeGreaterThan(0);
  });

  it("converts the error position in the message to line and column on later lines", () => {
    const result = parseJson('{\n  "a": 1,\n  "b": x\n}');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.line).toBe(3);
    expect(result.column).toBe(8);
  });

  it("falls back to line 1 column 1 when the message has no position", () => {
    const result = parseJson("");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.line).toBeGreaterThanOrEqual(1);
    expect(result.column).toBeGreaterThanOrEqual(1);
  });

  it("strips a leading BOM and parses the rest", () => {
    const result = parseJson("\uFEFF{}");
    expect(result).toEqual({ ok: true, value: {}, duplicateKeys: [] });
  });

  it("strips only one leading BOM", () => {
    expect(parseJson("\uFEFF\uFEFF{}").ok).toBe(false);
  });

  it("round-trips a 1 MB string value", () => {
    const big = "x".repeat(1024 * 1024);
    const result = parseJson(JSON.stringify({ big }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.value as { big: string }).big).toBe(big);
    expect(byteLength(stringifyJson(result.value, 0))).toBeGreaterThan(1024 * 1024);
  });

  it("supports tab indentation", () => {
    expect(stringifyJson({ a: 1 }, "\t")).toBe('{\n\t"a": 1\n}');
  });
});

describe("byteLength", () => {
  it("counts UTF-8 bytes", () => {
    expect(byteLength("é")).toBe(2);
    expect(byteLength("a")).toBe(1);
    expect(byteLength("€")).toBe(3);
    expect(byteLength("😀")).toBe(4);
    expect(byteLength("")).toBe(0);
  });
});

describe("sha256Hex", () => {
  it("hashes the empty string", async () => {
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("hashes abc", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("checkSize", () => {
  const cases = [
    ["open", SIZE_LIMITS.openFileBytes, 100 * 1024 * 1024],
    ["autosave", SIZE_LIMITS.autosaveBytes, 10 * 1024 * 1024],
    ["compare", SIZE_LIMITS.compareBytesPerSide, 5 * 1024 * 1024],
  ] as const;

  it.each(cases)("%s limit has the specified value", (_use, limit, expected) => {
    expect(limit).toBe(expected);
  });

  it.each(cases)("%s is allowed at exactly the limit and refused one byte above", (use, limit) => {
    expect(checkSize(limit, use)).toEqual({ allowed: true });
    const over = checkSize(limit + 1, use);
    expect(over.allowed).toBe(false);
    expect(over.reason).toContain(`${limit / (1024 * 1024)} MB`);
  });

  it("caps array comparison at 4,000,000 cells", () => {
    expect(SIZE_LIMITS.lcsCells).toBe(4_000_000);
  });
});
