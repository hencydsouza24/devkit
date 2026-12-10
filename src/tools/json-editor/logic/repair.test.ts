import { describe, expect, it } from "vitest";
import { repairJson } from "@/tools/json-editor/logic/repair";

function repaired(input: string): unknown {
  const result = repairJson(input);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.message);
  expect(result.changed).toBe(true);
  return JSON.parse(result.text);
}

describe("repairJson", () => {
  it("repairs single quotes", () => {
    expect(repaired("{'a': 'b'}")).toEqual({ a: "b" });
  });

  it("repairs trailing commas", () => {
    expect(repaired('{"a":[1,2,],}')).toEqual({ a: [1, 2] });
  });

  it("repairs comments", () => {
    expect(repaired('{\n// note\n"a": 1 /* inline */}')).toEqual({ a: 1 });
  });

  it("repairs unquoted keys", () => {
    expect(repaired("{a: 1, b: 2}")).toEqual({ a: 1, b: 2 });
  });

  it("returns valid JSON unchanged", () => {
    const text = '{\n  "a": 1\n}';
    expect(repairJson(text)).toEqual({ ok: true, text, changed: false });
  });

  it("turns NDJSON into a two-element array", () => {
    expect(repaired('{"a":1}\n{"a":2}')).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it("fails on garbage with a message", () => {
    const result = repairJson("<<<");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message.length).toBeGreaterThan(0);
  });
});

describe("repairJson on bare text", () => {
  it("rejects prose instead of wrapping it in a string", () => {
    expect(repairJson("hello world").ok).toBe(false);
  });

  it("fails on empty input with a message", () => {
    const result = repairJson("   ");
    expect(result.ok).toBe(false);
  });

  it("keeps a quoted string input repairable", () => {
    expect(repairJson("'x'")).toEqual({ ok: true, text: '"x"', changed: true });
  });
});
