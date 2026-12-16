import { invoke } from "@tauri-apps/api/core";
import { readFile } from "@tauri-apps/plugin-fs";
import { outputName } from "../logic/naming";
import type { Engine } from "./engine";

export function vectorizerEngine(template: () => string): Engine {
  return {
    id: "vectorizer",
    async convert(job) {
      const name = outputName(template(), job.name, "svg", new Date());
      const tempPath = await invoke<string>("engine_vectorize", {
        path: job.path,
        outputName: name,
        mode: job.settings.vectorize ?? "poster",
        optimize: job.settings.optimizeSvg !== false,
      });
      return [{ name, tempPath }];
    },
  };
}

// shortcut: runs on the main thread after a lazy import; move to a worker if large sound banks freeze the UI.
export function spessaEngine(id: "midi" | "soundfont", template: () => string): Engine {
  return {
    id,
    async convert(job) {
      const [{ convertMidi, convertSoundBank }, bytes] = await Promise.all([import("./spessa"), readFile(job.path)]);
      return [
        {
          name: outputName(template(), job.name, job.target, new Date()),
          bytes: id === "midi" ? convertMidi(bytes) : convertSoundBank(bytes, job.target),
        },
      ];
    },
  };
}
