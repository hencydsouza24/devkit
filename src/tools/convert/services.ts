import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readDir, writeFile } from "@tauri-apps/plugin-fs";
import { zipSync } from "fflate";
import { isTauri } from "@/lib/native/native";
import type { Output } from "./engines/engine";
import { dedupe } from "./logic/naming";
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
  /** Returns an unsubscribe function. */
  onDrop(handler: (paths: string[]) => void): () => void;
  engineStatus(): Promise<EngineStatus[]>;
  installEngine(id: DownloadId): Promise<void>;
  removeEngine(id: DownloadId): Promise<void>;
  /** Each save resolves to false when the user closes the dialog. */
  saveOne(output: Output): Promise<boolean>;
  saveToFolder(outputs: Output[]): Promise<boolean>;
  saveZip(outputs: Output[]): Promise<boolean>;
}

async function write(output: Output, to: string) {
  if ("bytes" in output) await writeFile(to, output.bytes, {});
  else await invoke("engine_save", { from: output.tempPath, to });
}

async function read(output: Output): Promise<Uint8Array> {
  if ("bytes" in output) return output.bytes;
  return new Uint8Array(await invoke<ArrayBuffer>("engine_read", { path: output.tempPath }));
}

export const nativeServices: ConvertServices = {
  async pickFiles() {
    return (await open({ multiple: true, title: "Choose files to convert" })) ?? [];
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
  async saveOne(output) {
    const to = await save({ defaultPath: output.name });
    if (!to) return false;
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
  async saveZip(outputs) {
    const to = await save({ defaultPath: "converted.zip" });
    if (!to) return false;
    const entries: Record<string, Uint8Array> = {};
    for (const output of outputs) {
      entries[dedupe(output.name, new Set(Object.keys(entries)))] = await read(output);
    }
    // shortcut: the archive is built in memory; stream it from Rust if people zip multi-GB videos.
    await writeFile(to, zipSync(entries, { level: 0 }));
    return true;
  },
};
