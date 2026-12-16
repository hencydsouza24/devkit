import { describe, expect, it } from "vitest";
import { classifyZip, safeEntries } from "./archive";

describe("classifyZip", () => {
  it.each([
    [["a.png", "b.png"], { kind: "sequence", ext: "png" }],
    [["a.png", "b.jpg"], { kind: "single-engine", engine: "magick" }],
    [["a.mp3", "b.flac"], { kind: "single-engine", engine: "ffmpeg" }],
    [["a.png", "b.mp3"], { kind: "mixed" }],
    [["a.md"], { kind: "single-engine", engine: "pandoc" }],
    [["x.mpd", "1.m4s"], { kind: "dash", manifest: "x.mpd" }],
    [["a.unknownext"], { kind: "mixed" }],
  ])("%j", (entries, expected) => {
    expect(classifyZip(entries)).toEqual(expected);
  });
});

describe("safeEntries", () => {
  it("drops traversal, absolute paths and macOS clutter", () => {
    expect(safeEntries(["../e", "a/../../e", "/etc/x", "ok.png", "d/ok2.png", "__MACOSX/a", "d/.DS_Store", "d/"])).toEqual(["ok.png", "d/ok2.png"]);
  });
});
