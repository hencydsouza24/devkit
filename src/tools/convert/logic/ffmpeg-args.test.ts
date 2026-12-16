import { describe, expect, it } from "vitest";
import { ffmpegArgs } from "./ffmpeg-args";
import { DEFAULT_SETTINGS, type Settings } from "./settings";

const run = (from: string, to: string, settings: Partial<Settings> = {}) =>
  ffmpegArgs(from, to, { ...DEFAULT_SETTINGS, ...settings }).join(" ");

describe("ffmpegArgs", () => {
  it("reads {input} and writes {output} last", () => {
    const args = ffmpegArgs("wav", "flac", DEFAULT_SETTINGS);
    expect(args).toContain("{input}");
    expect(args.at(-1)).toBe("{output}");
  });
  it("sets the audio bitrate, sample rate and channels", () => {
    expect(run("wav", "mp3", { audioBitrate: 192, sampleRate: 48000, channels: 1 })).toContain("-b:a 192k -ar 48000 -ac 1");
  });
  it("strips metadata only when asked", () => {
    expect(run("wav", "mp3", { metadata: "remove" })).toContain("-map_metadata -1");
    expect(run("wav", "mp3")).not.toContain("-map_metadata");
  });
  it("drops the video stream for an audio target", () => {
    expect(run("mp4", "mp3")).toContain("-vn");
  });
  it("builds a palette for gif", () => {
    expect(run("mov", "gif")).toContain("palettegen");
  });
  it("gives audio a picture track when the target is a video", () => {
    expect(run("mp3", "mp4")).toContain("-f lavfi -i color=");
    expect(run("mp3", "mp4")).toContain("-shortest");
  });
  it("uses codecs the container accepts", () => {
    expect(run("mp4", "webm")).toContain("-c:v libvpx-vp9");
    expect(run("mp4", "webm")).toContain("-c:a libopus");
    expect(run("mkv", "avi")).toContain("-c:v mpeg4");
  });
  it("honours an explicit codec such as VideoToolbox", () => {
    expect(run("mov", "mp4", { videoCodec: "h264_videotoolbox" })).toContain("-c:v h264_videotoolbox");
    expect(run("mov", "mp4", { videoCodec: "h264_videotoolbox" })).not.toContain("-preset");
  });
  it("applies fps, resolution and video bitrate", () => {
    const args = run("mov", "mp4", { fps: 24, resolution: "1280x720", videoBitrate: 2000 });
    expect(args).toContain("-r 24");
    expect(args).toContain("scale=1280:720");
    expect(args).toContain("-b:v 2000k");
  });
  it("applies the speed preset to x264 unless a bitrate is set", () => {
    expect(run("mov", "mp4", { speed: "fast" })).toContain("-preset fast");
    expect(run("mov", "mp4", { speed: "fast", videoBitrate: 900 })).not.toContain("-preset");
  });
  it("rejects a resolution that is not WxH instead of passing it into a filter", () => {
    expect(() => run("mov", "mp4", { resolution: "1280x720,movie=/etc/passwd" })).toThrow(/1920x1080/);
  });
  it("rejects a codec name that is not a plain identifier", () => {
    expect(() => run("mov", "mp4", { videoCodec: "x264 -f null" })).toThrow();
  });
});
