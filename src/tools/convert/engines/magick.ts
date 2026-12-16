import { invoke } from "@tauri-apps/api/core";
import { readFile } from "@tauri-apps/plugin-fs";
import { outputName } from "../logic/naming";
import type { Engine } from "./engine";
import type { MagickRequest, MagickResponse } from "./magick.worker";

export function magickEngine(template: () => string): Engine {
  return {
    id: "magick",
    async convert(job, _onProgress, signal) {
      const [wasm, bytes] = await Promise.all([
        invoke<ArrayBuffer>("engine_asset", { id: "magick" }),
        readFile(job.path),
      ]);
      signal.throwIfAborted();
      // A worker per job: terminating it is the only way to stop ImageMagick mid-conversion.
      const worker = new Worker(new URL("./magick.worker.ts", import.meta.url), { type: "module" });
      try {
        const result = await new Promise<MagickResponse>((resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          worker.onmessage = (event: MessageEvent<MagickResponse>) => resolve(event.data);
          worker.onerror = (event) => reject(new Error(event.message || "The image converter crashed."));
          worker.postMessage({ wasm, bytes, target: job.target, settings: job.settings } satisfies MagickRequest, [wasm]);
        });
        if ("error" in result) throw new Error(result.error);
        return [{ name: outputName(template(), job.name, job.target, new Date()), bytes: result.bytes }];
      } finally {
        worker.terminate();
      }
    },
  };
}
