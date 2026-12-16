import { describe, expect, it } from "vitest";
import { detectExt, correctedName } from "./detect";

const png = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89,
  0, 0, 0, 10, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0, 1, 0, 0, 5, 0, 1,
]);

describe("detection", () => {
  it("reads the format from the bytes", async () => {
    expect(await detectExt(png)).toBe("png");
    expect(await detectExt(new TextEncoder().encode("plain text"))).toBeNull();
  });
  it.each([
    ["photo.jpg", "png", "photo.png"],
    ["photo.jpeg", "jpg", "photo.jpeg"],
    ["clip.mov", "mp4", "clip.mov"],
    ["song.png", "mp3", "song.mp3"],
    ["notes.md", null, "notes.md"],
    ["book.epub", "zip", "book.epub"],
    ["raw.nef", "tif", "raw.nef"],
    ["noext", "gif", "noext.gif"],
  ])("%s detected as %s is treated as %s", (name, detected, expected) => {
    expect(correctedName(name, detected)).toBe(expected);
  });
});
