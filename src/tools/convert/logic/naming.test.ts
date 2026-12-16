import { describe, expect, it } from "vitest";
import { dedupe, extensionOf, isSource, outputName } from "./naming";

const now = new Date(2026, 11, 16, 14, 5, 9);

describe("outputName", () => {
  it("fills the template and appends the target extension", () => {
    expect(outputName("%name%_%date%", "a.b.png", "webp", now)).toBe("a.b_2026-12-16.webp");
    expect(outputName("%extension%-%time%", "x.PNG", "jpg", now)).toBe("png-14-05-09.jpg");
    expect(outputName("%unix%", "x.png", "jpg", now)).toBe(`${Math.floor(now.getTime() / 1000)}.jpg`);
  });
  it("cannot produce a path separator", () => {
    expect(outputName("../%name%/x", "a.png", "jpg", now)).not.toMatch(/[/:]/);
    expect(outputName("%datetime%", "a.png", "jpg", now)).not.toMatch(/[/:]/);
  });
  it("falls back to the source name when the template is blank", () => {
    expect(outputName("  ", "a.png", "jpg", now)).toBe("a.jpg");
  });
});

describe("dedupe", () => {
  it("suffixes before the extension until the name is free", () => {
    expect(dedupe("a.png", new Set())).toBe("a.png");
    expect(dedupe("a.png", new Set(["a.png"]))).toBe("a (1).png");
    expect(dedupe("a.png", new Set(["a.png", "a (1).png"]))).toBe("a (2).png");
  });
  it("treats names that differ only in case as taken, as APFS does", () => {
    expect(dedupe("A.png", new Set(["a.png"]))).toBe("A (1).png");
  });
});

describe("protecting files on disk", () => {
  const nfd = "cafe\u{301}.jpg";
  const nfc = "caf\u{e9}.jpg";
  it("treats NFC and NFD spellings of one name as taken, as APFS does", () => {
    expect(dedupe(nfc, new Set([nfd]))).not.toBe(nfc);
  });
  it("recognises a destination that is one of the source files", () => {
    expect(isSource("/a/Song.M4A", ["/x.wav", "/a/song.m4a"])).toBe(true);
    expect(isSource(`/a/${nfd}`, [`/a/${nfc}`])).toBe(true);
    expect(isSource("/a/song (1).m4a", ["/a/song.m4a"])).toBe(false);
  });
});

describe("extensionOf", () => {
  it.each([["a.TAR.Gz", "gz"], ["noext", ""], [".env", ""], ["ü b.mp3", "mp3"]] as const)("%s -> %s", (name, ext) => {
    expect(extensionOf(name)).toBe(ext);
  });
});
