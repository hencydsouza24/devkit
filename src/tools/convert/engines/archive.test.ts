import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { createQueue } from "../store/queue";
import type { Engine } from "./engine";

const files = (...names: string[]) => names.map((name) => ({ name, path: `/cache/${name}` }));
const io = {
  read: async () => new Uint8Array([9]),
  sequence: async () => "/cache/frames/%06d.png",
};

describe("archives in the queue", () => {
  it("explodes a mixed zip into one item per convertible file", () => {
    const queue = createQueue({}, {}, io);
    queue.getState().addArchive("/a/mix.zip", files("a.png", "b.mp3", "c.nope"));
    expect(queue.getState().items.map((i) => i.name)).toEqual(["a.png", "b.mp3"]);
  });

  it("keeps a single-engine zip as one item and converts it to a zip", async () => {
    const engine: Engine = { id: "ffmpeg", convert: async (job) => [{ name: `${job.name}.ogg`, bytes: new Uint8Array([1]) }] };
    const queue = createQueue({ ffmpeg: engine }, {}, io);
    queue.getState().addArchive("/a/songs.zip", files("a.mp3", "b.flac"));
    expect(queue.getState().items).toHaveLength(1);
    queue.getState().setAllTargets("ogg");
    await queue.getState().convertAll();
    const [output] = queue.getState().items[0].outputs;
    expect(output.name).toBe("songs.zip");
    if (!("bytes" in output)) throw new Error("expected bytes");
    expect(Object.keys(unzipSync(output.bytes)).sort()).toEqual(["a.mp3.ogg", "b.flac.ogg"]);
  });

  it("adds a report for the files that failed, and fails only if all did", async () => {
    const engine: Engine = {
      id: "ffmpeg",
      convert: async (job) => {
        if (job.name === "b.flac") throw new Error("corrupt");
        return [{ name: "a.ogg", bytes: new Uint8Array([1]) }];
      },
    };
    const queue = createQueue({ ffmpeg: engine }, {}, io);
    queue.getState().addArchive("/a/songs.zip", files("a.mp3", "b.flac"));
    queue.getState().setAllTargets("ogg");
    await queue.getState().convertAll();
    const [output] = queue.getState().items[0].outputs;
    if (!("bytes" in output)) throw new Error("expected bytes");
    expect(strFromU8(unzipSync(output.bytes)["conversion-errors.txt"])).toContain("b.flac: corrupt");

    const dead = createQueue({ ffmpeg: { id: "ffmpeg", convert: () => Promise.reject(new Error("nope")) } }, {}, io);
    dead.getState().addArchive("/a/songs.zip", files("a.mp3", "b.flac"));
    await dead.getState().convertAll();
    expect(dead.getState().items[0].status).toBe("failed");
  });

  it("turns an image sequence into one video, reading the frames as a pattern", async () => {
    const jobs: unknown[] = [];
    const engine: Engine = {
      id: "ffmpeg",
      convert: async (job) => {
        jobs.push(job);
        return [{ name: "out.mp4", bytes: new Uint8Array([1]) }];
      },
    };
    const queue = createQueue({ ffmpeg: engine }, {}, io);
    queue.getState().addArchive("/a/frames.zip", files("1.png", "2.png"));
    const [item] = queue.getState().items;
    expect(item.targets.map((t) => t.ext)).toEqual(expect.arrayContaining(["mp4", "webm", "gif", "jpg"]));
    queue.getState().setTarget(item.id, "mp4");
    await queue.getState().convertAll();
    expect(jobs).toEqual([expect.objectContaining({ path: "/cache/frames/%06d.png", target: "mp4", sequence: true })]);
  });

  it("orders unpadded frame names by their number", async () => {
    const seen: string[][] = [];
    const queue = createQueue(
      { ffmpeg: { id: "ffmpeg", convert: async () => [{ name: "o.mp4", bytes: new Uint8Array([1]) }] } },
      {},
      { read: io.read, sequence: async (paths) => (seen.push(paths), "/cache/frames/%06d.png") },
    );
    queue.getState().addArchive("/a/frames.zip", files("1.png", "10.png", "11.png", "2.png"));
    queue.getState().setTarget(queue.getState().items[0].id, "mp4");
    await queue.getState().convertAll();
    expect(seen).toEqual([["/cache/1.png", "/cache/2.png", "/cache/10.png", "/cache/11.png"]]);
  });

  it("adds a DASH zip as its manifest", () => {
    const queue = createQueue({}, {}, io);
    queue.getState().addArchive("/a/stream.zip", files("s.mpd", "1.m4s"));
    expect(queue.getState().items).toMatchObject([{ name: "s.mpd", path: "/cache/s.mpd", category: "video" }]);
  });
});
