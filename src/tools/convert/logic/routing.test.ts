import { describe, expect, it } from "vitest";
import { categoryOf, targetsFor } from "./routing";

const exts = (from: string) => targetsFor(from).map((t) => t.ext);

describe("targetsFor", () => {
  it("lets a video become audio or an animation", () => {
    expect(exts("mp4")).toEqual(expect.arrayContaining(["mp3", "gif", "webm"]));
  });
  it("lets audio become a video", () => {
    expect(exts("mp3")).toContain("mp4");
  });
  it("keeps documents to documents", () => {
    expect(exts("docx")).toContain("md");
    expect(exts("docx")).not.toContain("png");
  });
  it("does not render MIDI to audio, and keeps soundfonts to soundfonts", () => {
    expect(exts("mid")).toContain("kar");
    expect(exts("mid")).not.toContain("mp3");
    expect(exts("mid")).not.toContain("sf2");
    expect(exts("sf2")).toContain("dls");
  });
  it("never offers a read-only format as a target", () => {
    expect(exts("png")).not.toContain("heic");
    expect(exts("wav")).not.toContain("ape");
  });
  it("sends raster to svg through the vectorizer first", () => {
    expect(targetsFor("png").find((t) => t.ext === "svg")?.engines[0]).toBe("vectorizer");
  });
  it("turns an svg into a pdf with the native renderer", () => {
    expect(targetsFor("svg").find((t) => t.ext === "pdf")).toMatchObject({ category: "document", engines: ["svgpdf"] });
    expect(exts("svg")).toContain("png");
  });
  it("only makes a pdf from an svg", () => {
    expect(exts("png")).not.toContain("pdf");
    expect(exts("docx")).not.toContain("pdf");
  });
  it("offers both engines where they overlap", () => {
    expect(targetsFor("gif").find((t) => t.ext === "webp")?.engines).toEqual(["magick", "ffmpeg"]);
  });
  it("is case-insensitive and empty for unknown input", () => {
    expect(exts("PNG")).toContain("webp");
    expect(exts("nope")).toEqual([]);
  });
});

describe("categoryOf", () => {
  it.each([["heic", "image"], ["flac", "audio"], ["mkv", "video"], ["epub", "document"], ["zip", "archive"], ["gif", "image"]] as const)("%s is %s", (ext, category) => {
    expect(categoryOf(ext)).toBe(category);
  });
  it("is null for unknown", () => {
    expect(categoryOf("nope")).toBeNull();
  });
});
