import type { Settings } from "../logic/settings";
import type { EngineId } from "../logic/routing";

export interface Job {
  id: string;
  /** Absolute path of the source file. */
  path: string;
  /** Source file name, which for a file taken out of an archive is not the name on disk. */
  name: string;
  target: string;
  settings: Settings;
  /** `path` is a numbered frame pattern such as `/dir/%06d.png`. */
  sequence?: boolean;
}

export type Output =
  | { name: string; bytes: Uint8Array }
  /** A finished file in devkit's cache directory. */
  | { name: string; tempPath: string };

export interface Engine {
  id: EngineId;
  /** `onProgress` gets 0..1. Rejects if `signal` aborts. */
  convert(job: Job, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Output[]>;
}

export type Engines = Partial<Record<EngineId, Engine>>;
