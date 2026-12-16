import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open, save } from "@tauri-apps/plugin-dialog";
import { open as openFile, readDir, writeFile } from "@tauri-apps/plugin-fs";
import { zipSync } from "fflate";
import { isTauri } from "@/lib/native/native";
import type { ArchiveIo } from "./engines/archive";
import type { Output } from "./engines/engine";
import { correctedName, detectExt, DETECT_BYTES } from "./logic/detect";
import { dedupe, isSource } from "./logic/naming";
import { useConvertDefaults } from "./store/defaults";
import type { EngineId } from "./logic/routing";

export type DownloadId = "ffmpeg" | "pandoc" | "magick";

/** What an engine needs downloaded before it can run; the others ship as code. */
export const DOWNLOAD_FOR: Partial<Record<EngineId, DownloadId>> = {
  ffmpeg: "ffmpeg",
  pandoc: "pandoc",
  magick: "magick",
};

export interface EngineStatus {
  id: DownloadId;
  installed: boolean;
  sizeBytes: number;
}

/** Everything the Convert screens need from the outside world. Stories pass fakes. */
export interface ConvertServices {
  pickFiles(): Promise<string[]>;
  /** Extracts a zip and returns its files: `name` is the path inside the zip. */
  openZip(path: string): Promise<{ name: string; path: string }[]>;
  /** The name to treat the file as, which differs from its own when detection is on and finds a wrong extension. */
  nameFor(path: string): Promise<string>;
  /** Returns an unsubscribe function. */
  onDrop(handler: (paths: string[]) => void): () => void;
  engineStatus(): Promise<EngineStatus[]>;
  installEngine(id: DownloadId): Promise<void>;
  removeEngine(id: DownloadId): Promise<void>;
  /** Each save resolves to false when the user closes the dialog. */
  /** `sources` are the files being converted from; they are never accepted as a destination. */
  saveOne(output: Output, sources: readonly string[]): Promise<boolean>;
  saveToFolder(outputs: Output[]): Promise<boolean>;
  saveZip(outputs: Output[], sources: readonly string[]): Promise<boolean>;
}

const ORIGINAL = "That is one of the original files. Pick another name or folder.";

async function write(output: Output, to: string) {
  if ("bytes" in output) await writeFile(to, output.bytes, {});
  else await invoke("engine_save", { from: output.tempPath, to });
}

export const archiveIo: ArchiveIo = {
  read,
  sequence: (files) => invoke<string>("engine_sequence", { files }),
};

async function read(output: Output): Promise<Uint8Array> {
  if ("bytes" in output) return output.bytes;
  return new Uint8Array(await invoke<ArrayBuffer>("engine_read", { path: output.tempPath }));
}

export const nativeServices: ConvertServices = {
  async pickFiles() {
    return (await open({ multiple: true, title: "Choose files to convert" })) ?? [];
  },
  async openZip(path) {
    const { dir, entries } = await invoke<{ dir: string; entries: string[] }>("engine_unzip", { path });
    return entries.map((name) => ({ name, path: `${dir}/${name}` }));
  },
  async nameFor(path) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (!useConvertDefaults.getState().detect) return name;
    const file = await openFile(path, { read: true });
    try {
      const bytes = new Uint8Array(DETECT_BYTES);
      const read = (await file.read(bytes)) ?? 0;
      return correctedName(name, await detectExt(bytes.subarray(0, read)));
    } finally {
      await file.close();
    }
  },
  onDrop(handler) {
    if (!isTauri()) return () => {};
    const listening = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === "drop") handler(event.payload.paths);
    });
    return () => void listening.then((off) => off());
  },
  engineStatus: () => invoke<EngineStatus[]>("engine_status"),
  installEngine: (id) => invoke("engine_install", { id }),
  removeEngine: (id) => invoke("engine_remove", { id }),
  async saveOne(output, sources) {
    const to = await save({ defaultPath: output.name });
    if (!to) return false;
    if (isSource(to, sources)) throw new Error(ORIGINAL);
    await write(output, to);
    return true;
  },
  async saveToFolder(outputs) {
    const folder = await open({ directory: true, recursive: true, title: "Save converted files to" });
    if (!folder) return false;
    const taken = new Set((await readDir(folder)).map((entry) => entry.name));
    for (const output of outputs) {
      const name = dedupe(output.name, taken);
      taken.add(name);
      await write(output, `${folder}/${name}`);
    }
    return true;
  },
  async saveZip(outputs, sources) {
    const to = await save({ defaultPath: "converted.zip" });
    if (!to) return false;
    if (isSource(to, sources)) throw new Error(ORIGINAL);
    const entries: Record<string, Uint8Array> = {};
    for (const output of outputs) {
      entries[dedupe(output.name, new Set(Object.keys(entries)))] = await read(output);
    }
    // shortcut: the archive is built in memory; stream it from Rust if people zip multi-GB videos.
    await writeFile(to, zipSync(entries, { level: 0 }));
    return true;
  },
};
