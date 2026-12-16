// Runs every ffmpeg target against a real binary. Skipped unless DEVKIT_FFMPEG is the path to one:
//   DEVKIT_FFMPEG=/path/to/ffmpeg pnpm exec vitest run --project unit ffmpeg-args.live
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ffmpegArgs } from "./ffmpeg-args";
import { FORMATS } from "./formats";
import { DEFAULT_SETTINGS } from "./settings";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const binary = env.DEVKIT_FFMPEG;

describe.skipIf(!binary)("ffmpeg, live", () => {
  const dir = binary ? mkdtempSync(join(tmpdir(), "devkit-ffmpeg-")) : "";
  const ff = (args: string[]) => execFileSync(binary!, args, { stdio: "pipe" });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const video = join(dir, "in.mp4");
  const audio = join(dir, "in.wav");
  if (binary) {
    ff(["-f", "lavfi", "-i", "testsrc=duration=1:size=320x240:rate=25", "-f", "lavfi", "-i", "sine=duration=1", "-shortest", "-pix_fmt", "yuv420p", video]);
    ff(["-f", "lavfi", "-i", "sine=duration=1", audio]);
  }

  const targets = FORMATS.filter((f) => f.engine === "ffmpeg" && f.write);
  it.each(targets.map((f) => [f.ext, f.category] as const))(
    "writes .%s (%s)",
    (ext, category) => {
      const fromAudio = category === "audio";
      const input = fromAudio ? audio : video;
      const output = join(dir, `out.${ext === "alac" ? "m4a" : ext}`);
      const args = ffmpegArgs(fromAudio ? "wav" : "mp4", ext, DEFAULT_SETTINGS).map((a) =>
        a === "{input}" ? input : a === "{output}" ? output : a,
      );
      ff(args);
      expect(statSync(output).size).toBeGreaterThan(0);
      rmSync(output);
    },
    60_000,
  );

  it.each(["mp4", "webm", "mkv"])("turns audio into .%s", (ext) => {
    const output = join(dir, `audio.${ext}`);
    ff(ffmpegArgs("wav", ext, DEFAULT_SETTINGS).map((a) => (a === "{input}" ? audio : a === "{output}" ? output : a)));
    expect(statSync(output).size).toBeGreaterThan(0);
  }, 60_000);
});
