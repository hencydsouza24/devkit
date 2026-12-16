import { zipSync, strToU8 } from "fflate";
import { dedupe, extensionOf } from "../logic/naming";
import type { EngineId } from "../logic/routing";
import type { Engine, Job, Output } from "./engine";

export interface ArchiveFile {
  name: string;
  path: string;
}

export interface ArchiveIo {
  read(output: Output): Promise<Uint8Array>;
  /** Lays the files out as numbered frames and returns the pattern that reads them. */
  sequence(paths: string[]): Promise<string>;
}

interface ArchiveJob {
  job: Job;
  files: ArchiveFile[];
  engineId: EngineId;
  /** All frames become one output, instead of one output per file. */
  asVideo: boolean;
  engineFor(file: ArchiveFile): Engine | undefined;
}

export async function convertArchive(
  { job, files, asVideo, engineFor }: ArchiveJob,
  io: ArchiveIo,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Output[]> {
  if (asVideo) {
    const engine = engineFor(files[0]);
    if (!engine) throw new Error("This archive cannot be converted to that format.");
    const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const path = await io.sequence(ordered.map((file) => file.path));
    return engine.convert({ ...job, path, sequence: true }, onProgress, signal);
  }
  const entries: Record<string, Uint8Array> = {};
  const failures: string[] = [];
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    try {
      const engine = engineFor(file);
      if (!engine) throw new Error(`cannot convert .${extensionOf(file.name)} to .${job.target}`);
      const same = extensionOf(file.name) === job.target;
      const outputs = same
        ? [{ name: file.name.split("/").at(-1) ?? file.name, tempPath: file.path }]
        : await engine.convert({ ...job, path: file.path, name: file.name.split("/").at(-1) ?? file.name }, () => {}, signal);
      for (const output of outputs) {
        entries[dedupe(output.name, new Set(Object.keys(entries)))] = await io.read(output);
      }
    } catch (error) {
      signal.throwIfAborted();
      failures.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
    onProgress((index + 1) / files.length);
  }
  if (failures.length === files.length) throw new Error(failures.join("\n"));
  if (failures.length > 0) entries["conversion-errors.txt"] = strToU8(failures.join("\n"));
  const stem = job.name.replace(/\.zip$/i, "");
  return [{ name: `${stem}.zip`, bytes: zipSync(entries, { level: 0 }) }];
}
