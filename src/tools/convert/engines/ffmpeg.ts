import { Channel, invoke } from "@tauri-apps/api/core";
import { ffmpegArgs } from "../logic/ffmpeg-args";
import { extensionOf, outputName } from "../logic/naming";
import type { Engine, Job } from "./engine";

interface RunResult {
  outputPath: string;
  stdout: string;
}

export async function runProgram(
  program: "ffmpeg" | "ffprobe" | "pandoc",
  job: Pick<Job, "path">,
  outputName: string,
  args: string[],
  signal: AbortSignal,
  onLine: (line: string) => void = () => {},
): Promise<RunResult> {
  signal.throwIfAborted();
  const id = crypto.randomUUID();
  const onEvent = new Channel<string>();
  onEvent.onmessage = onLine;
  const cancel = () => void invoke("engine_cancel", { id });
  signal.addEventListener("abort", cancel, { once: true });
  try {
    return await invoke<RunResult>("engine_run", { job: { id, program, input: job.path, outputName, args }, onEvent });
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function ffmpegEngine(template: () => string): Engine {
  return {
    id: "ffmpeg",
    async convert(job, onProgress, signal) {
      const probe = job.sequence
        ? null
        : await runProgram("ffprobe", job, "probe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "{input}"], signal);
      const duration = probe ? Number.parseFloat(probe.stdout) : 0;
      // ALAC is a codec; its file is an .m4a.
      const name = outputName(template(), job.name, job.target === "alac" ? "m4a" : job.target, new Date());
      const result = await runProgram(
        "ffmpeg",
        job,
        name,
        ffmpegArgs(job.sequence ? "sequence" : extensionOf(job.name), job.target, job.settings),
        signal,
        (line) => {
          const match = /^out_time_us=(\d+)/.exec(line);
          if (match && duration > 0) onProgress(Math.min(0.99, Number(match[1]) / 1e6 / duration));
        },
      );
      return [{ name, tempPath: result.outputPath }];
    },
  };
}
