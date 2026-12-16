import { pandocArgs } from "../logic/pandoc-args";
import { extensionOf, outputName } from "../logic/naming";
import type { Engine } from "./engine";
import { runProgram } from "./ffmpeg";

export function pandocEngine(template: () => string): Engine {
  return {
    id: "pandoc",
    async convert(job, _onProgress, signal) {
      const name = outputName(template(), job.name, job.target, new Date());
      const result = await runProgram("pandoc", job, name, pandocArgs(extensionOf(job.name), job.target), signal);
      return [{ name, tempPath: result.outputPath }];
    },
  };
}
