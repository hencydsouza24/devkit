import { describe, expect, it } from "vitest";
import { normalizeJson } from "@/tools/compare/logic/normalize-json";

const textOf = (source: string) => {
  const result = normalizeJson(source);
  if (!result.ok) throw new Error(result.message);
  return result.text;
};

describe("normalizeJson", () => {
  it("ignores key order and formatting but keeps array order", () => {
    expect(textOf('{"b":[2,1],"a":{"d":1,"c":2}}')).toBe(textOf('{ "a": { "c": 2, "d": 1 },\n "b": [2, 1] }'));
    expect(textOf("[2,1]")).not.toBe(textOf("[1,2]"));
  });

  it("keeps big numbers exact", () => {
    expect(textOf('{"id":12345678901234567890}')).toContain("12345678901234567890");
  });

  it("reports where a side is invalid and treats a blank side as empty", () => {
    expect(normalizeJson('{"a":')).toMatchObject({ ok: false, line: 1 });
    expect(textOf("  \n")).toBe("");
  });
});
