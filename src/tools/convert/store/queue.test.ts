import { describe, expect, it } from "vitest";
import type { Engine, Engines, Output } from "../engines/engine";
import { createQueue } from "./queue";

const out: Output[] = [{ name: "o", bytes: new Uint8Array([1]) }];
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function gated(id: Engine["id"]) {
  const waiting: (() => void)[] = [];
  const engine: Engine = {
    id,
    convert: (_job, _progress, signal) =>
      new Promise((resolve, reject) => {
        waiting.push(() => resolve(out));
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  };
  return { engine, waiting };
}

describe("a zip of svgs", () => {
  const zip = (names: string[]) => names.map((name) => ({ name, path: `/tmp/${name}` }));

  it("can become a zip of pdfs, and still of pngs", () => {
    const queue = createQueue({});
    queue.getState().addArchive("/a/qr.zip", zip(["a.svg", "b.svg", "c.svg"]));
    const [item] = queue.getState().items;
    expect(item.targets.find((t) => t.ext === "pdf")?.engines).toEqual(["svgpdf"]);
    expect(item.targets.find((t) => t.ext === "png")?.engines).toContain("magick");
  });

  it("does not offer pdf for a zip of photos", () => {
    const queue = createQueue({});
    queue.getState().addArchive("/a/pics.zip", zip(["a.png", "b.png"]));
    expect(queue.getState().items[0].targets.map((t) => t.ext)).not.toContain("pdf");
  });

  it("is converted file by file into one zip", async () => {
    const seen: string[] = [];
    const svgpdf: Engine = {
      id: "svgpdf",
      convert: async (job) => {
        seen.push(job.name);
        return [{ name: job.name.replace(/\.svg$/, ".pdf"), bytes: new Uint8Array([37, 80, 68, 70]) }];
      },
    };
    const io = { read: async (output: Output) => ("bytes" in output ? output.bytes : new Uint8Array()), sequence: async () => "" };
    const queue = createQueue({ svgpdf }, {}, io);
    queue.getState().addArchive("/a/qr.zip", zip(["a.svg", "b.svg"]));
    const [item] = queue.getState().items;
    queue.getState().setTarget(item.id, "pdf");
    await queue.getState().convert(item.id);
    const [done] = queue.getState().items;
    expect(seen).toEqual(["a.svg", "b.svg"]);
    expect(done).toMatchObject({ status: "done" });
    expect(done.outputs).toMatchObject([{ name: "qr.zip" }]);
  });
});

describe("queue", () => {
  it("gives a new file its category and first target", () => {
    const queue = createQueue({});
    queue.getState().add(["/a/photo.PNG", "/a/what.nope"]);
    const [photo, unknown] = queue.getState().items;
    expect(photo).toMatchObject({ name: "photo.PNG", category: "image", status: "idle" });
    expect(photo.target).not.toBeNull();
    expect(unknown).toMatchObject({ category: null, target: null });
  });

  it.each([["a.bmp", "png"], ["a.png", "jpg"], ["a.flac", "mp3"], ["a.mp3", "wav"], ["a.mkv", "mp4"], ["a.mp4", "webm"], ["a.docx", "md"], ["a.md", "docx"]])(
    "starts %s on the common target %s",
    (file, target) => {
      const queue = createQueue({});
      queue.getState().add([file]);
      expect(queue.getState().items[0].target).toBe(target);
    },
  );

  it("uses the caller's default target when the file can become it", () => {
    const queue = createQueue({}, { defaultTarget: () => "webp" });
    queue.getState().add(["/a/p.png", "/a/s.mp3"]);
    expect(queue.getState().items.map((i) => i.target)).toEqual(["webp", expect.not.stringMatching("webp")]);
  });

  it("sets a target only on items that support it", () => {
    const queue = createQueue({});
    queue.getState().add(["/a/p.png", "/a/s.mp3"]);
    const before = queue.getState().items[1].target;
    queue.getState().setAllTargets("jpg");
    expect(queue.getState().items.map((i) => i.target)).toEqual(["jpg", before]);
  });

  it("runs video one at a time and other work three at a time", async () => {
    const ffmpeg = gated("ffmpeg");
    const magick = gated("magick");
    const queue = createQueue({ ffmpeg: ffmpeg.engine, magick: magick.engine });
    queue.getState().add(["/1.mp4", "/2.mp4", "/1.bmp", "/2.bmp", "/3.bmp", "/4.bmp"]);
    queue.getState().setAllTargets("mkv");
    queue.getState().setAllTargets("tga");
    void queue.getState().convertAll();
    await tick();
    expect(ffmpeg.waiting).toHaveLength(1);
    expect(magick.waiting).toHaveLength(3);
    queue.getState().stopAll();
  });

  it("returns stopped items to idle, including ones that had not started", async () => {
    const ffmpeg = gated("ffmpeg");
    const queue = createQueue({ ffmpeg: ffmpeg.engine });
    queue.getState().add(["/1.mp4", "/2.mp4"]);
    queue.getState().setAllTargets("mkv");
    const done = queue.getState().convertAll();
    await tick();
    queue.getState().stopAll();
    await done;
    expect(queue.getState().items.map((i) => i.status)).toEqual(["idle", "idle"]);
    expect(ffmpeg.waiting).toHaveLength(1);
  });

  it("marks an item failed when the engine returns nothing", async () => {
    const empty: Engine = { id: "magick", convert: async () => [] };
    const queue = createQueue({ magick: empty });
    queue.getState().add(["/a.bmp"]);
    queue.getState().setAllTargets("tga");
    await queue.getState().convertAll();
    expect(queue.getState().items[0]).toMatchObject({ status: "failed" });
  });

  it("keeps the engine's message on failure", async () => {
    const broken: Engines = { magick: { id: "magick", convert: () => Promise.reject(new Error("bad header")) } };
    const queue = createQueue(broken);
    queue.getState().add(["/a.bmp"]);
    queue.getState().setAllTargets("tga");
    await queue.getState().convertAll();
    expect(queue.getState().items[0].error).toBe("bad header");
  });

  it("clear('failed') keeps finished items", async () => {
    const ok: Engine = { id: "magick", convert: async () => out };
    const queue = createQueue({ magick: ok });
    queue.getState().add(["/a.bmp", "/b.mp3"]);
    queue.getState().setTarget(queue.getState().items[0].id, "tga");
    await queue.getState().convertAll();
    expect(queue.getState().items.map((i) => i.status)).toEqual(["done", "failed"]);
    queue.getState().clear("failed");
    expect(queue.getState().items.map((i) => i.name)).toEqual(["a.bmp"]);
  });
});
