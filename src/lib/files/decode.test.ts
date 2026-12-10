import { describe, expect, it } from "vitest";
import { decodeUtf8Strict } from "@/lib/files/decode";

const encode = (text: string) => new TextEncoder().encode(text);

describe("decodeUtf8Strict", () => {
  it("decodes plain UTF-8", () => {
    expect(decodeUtf8Strict(encode('{"a":"héllo €"}'))).toEqual({
      ok: true,
      text: '{"a":"héllo €"}',
      hadBom: false,
    });
  });

  it("strips a UTF-8 BOM and reports it", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...encode("{}")]);
    expect(decodeUtf8Strict(bytes)).toEqual({
      ok: true,
      text: "{}",
      hadBom: true,
    });
  });

  it("rejects invalid UTF-8", () => {
    expect(decodeUtf8Strict(new Uint8Array([0xff, 0xfe, 0xfa]))).toEqual({
      ok: false,
      reason: "not-utf8",
    });
  });

  it("decodes an empty array to empty text", () => {
    expect(decodeUtf8Strict(new Uint8Array())).toEqual({
      ok: true,
      text: "",
      hadBom: false,
    });
  });

  it("decodes a 2 MB string", () => {
    const text = "x".repeat(2 * 1024 * 1024);
    const result = decodeUtf8Strict(encode(text));
    expect(result.ok && result.text.length).toBe(text.length);
  });
});
