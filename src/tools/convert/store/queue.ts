import pLimit from "p-limit";
import { createStore } from "zustand/vanilla";
import { convertArchive, type ArchiveFile, type ArchiveIo } from "../engines/archive";
import type { Engines, Output } from "../engines/engine";
import { classifyZip, safeEntries } from "../logic/archive";
import { extensionOf } from "../logic/naming";
import { FORMATS } from "../logic/formats";
import { categoryOf, targetsFor, type Category, type EngineId, type Target } from "../logic/routing";
import { DEFAULT_SETTINGS, type Settings } from "../logic/settings";

export interface Item {
  id: string;
  path: string;
  name: string;
  category: Category | null;
  targets: Target[];
  target: string | null;
  /** Set when the user picked between engines that both do this conversion. */
  engine: EngineId | null;
  settings: Settings;
  status: "idle" | "queued" | "running" | "done" | "failed";
  /** 0..1, or null when the engine does not report progress. */
  progress: number | null;
  error: string | null;
  outputs: Output[];
  /** Set when the item is a whole zip: the files extracted from it. */
  files?: ArchiveFile[];
}

export interface QueueState {
  items: Item[];
  add(paths: string[], name?: (path: string) => string): void;
  addArchive(zipPath: string, files: ArchiveFile[]): void;
  setTarget(id: string, target: string): void;
  setAllTargets(target: string): void;
  setEngine(id: string, engine: EngineId): void;
  setSettings(id: string, settings: Settings): void;
  convert(id: string): Promise<void>;
  convertAll(): Promise<void>;
  stopAll(): void;
  remove(id: string): void;
  clear(which: "all" | "done" | "failed"): void;
}

export interface QueueOptions {
  defaultTarget?(category: Category): string | null;
  defaultSettings?(category: Category | null): Settings;
}

/** What a file starts out converting to, first one it supports and is not already. */
const COMMON: Record<Category, readonly string[]> = {
  image: ["png", "jpg"],
  audio: ["mp3", "wav"],
  video: ["mp4", "webm"],
  document: ["md", "docx"],
  archive: [],
};

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function engineFor(item: Item): EngineId | null {
  const engines = item.targets.find((t) => t.ext === item.target)?.engines ?? [];
  return item.engine && engines.includes(item.engine) ? item.engine : (engines[0] ?? null);
}

/** Engines that can read every file in the zip. The vectorizer is left out: it is for single raster files. */
function enginesReadingAll(files: ArchiveFile[], engine: EngineId): Set<EngineId> {
  const reading = files.map((file) => new Set(FORMATS.filter((f) => f.read && f.ext === extensionOf(file.name)).map((f) => f.engine)));
  const all = [...reading[0]].filter((e) => e !== "vectorizer" && reading.every((set) => set.has(e)));
  return new Set([engine, ...all]);
}

function archiveTargets(files: ArchiveFile[], engine: EngineId, sequence: boolean): Target[] {
  const capable = enginesReadingAll(files, engine);
  const usable = (t: Target) => t.engines.filter((e) => capable.has(e));
  const perFile = files.map((file) => targetsFor(extensionOf(file.name)).filter((t) => usable(t).length > 0));
  const own = extensionOf(files[0].name);
  const shared = (perFile.find((_, i) => extensionOf(files[i].name) === own) ?? [])
    .filter((t) => perFile.every((targets, i) => extensionOf(files[i].name) === t.ext || targets.some((o) => o.ext === t.ext)))
    .map((t): Target => ({ ...t, engines: usable(t) }));
  if (!sequence) return shared;
  const videos = ["mp4", "webm", "mov", "mkv", "gif"].map((ext): Target => ({ ext, category: "video", engines: ["ffmpeg"] }));
  return [...videos, ...shared.filter((t) => !videos.some((v) => v.ext === t.ext))];
}

const noIo: ArchiveIo = {
  read: () => Promise.reject(new Error("Archives are not available here.")),
  sequence: () => Promise.reject(new Error("Archives are not available here.")),
};

export function createQueue(engines: Engines, options: QueueOptions = {}, io: ArchiveIo = noIo) {
  const running = new Map<string, AbortController>();
  const lanes = { heavy: pLimit(1), light: pLimit(3) };

  return createStore<QueueState>()((set, get) => {
    const patch = (id: string, changes: Partial<Item>) =>
      set((state) => ({ items: state.items.map((item) => (item.id === id ? { ...item, ...changes } : item)) }));

    const run = async (id: string) => {
      if (running.has(id)) return;
      const first = get().items.find((item) => item.id === id);
      if (!first) return;
      const controller = new AbortController();
      running.set(id, controller);
      patch(id, { status: "queued", error: null, outputs: [], progress: null });
      const lane = engineFor(first) === "ffmpeg" ? lanes.heavy : lanes.light;
      try {
        await lane(async () => {
          controller.signal.throwIfAborted();
          const item = get().items.find((entry) => entry.id === id);
          if (!item) return;
          const engineId = engineFor(item);
          const engine = engineId ? engines[engineId] : undefined;
          if (!engine || !item.target) throw new Error("This file cannot be converted to that format.");
          patch(id, { status: "running" });
          const job = { id, path: item.path, name: item.name, target: item.target, settings: item.settings };
          const onProgress = (progress: number) => patch(id, { progress });
          const target = item.targets.find((t) => t.ext === item.target);
          const outputs = item.files
            ? await convertArchive(
                {
                  job,
                  files: item.files,
                  engineId: engine.id,
                  asVideo: target?.category === "video" && classifyZip(item.files.map((f) => f.name)).kind === "sequence",
                  engineFor: () => engine,
                },
                io,
                onProgress,
                controller.signal,
              )
            : await engine.convert(job, onProgress, controller.signal);
          controller.signal.throwIfAborted();
          if (outputs.length === 0 || outputs.some((o) => "bytes" in o && o.bytes.length === 0)) {
            throw new Error("The converter produced an empty file.");
          }
          patch(id, { status: "done", outputs, progress: 1 });
        });
      } catch (error) {
        patch(
          id,
          controller.signal.aborted
            ? { status: "idle", progress: null }
            : { status: "failed", progress: null, error: error instanceof Error ? error.message : String(error) },
        );
      } finally {
        running.delete(id);
      }
    };

    return {
      items: [],
      add: (paths, name = baseName) =>
        set((state) => ({
          items: [
            ...state.items,
            ...paths.map((path): Item => {
              const fileName = name(path);
              const ext = extensionOf(fileName);
              const category = categoryOf(ext);
              const targets = targetsFor(ext);
              const preferred = category ? options.defaultTarget?.(category) : null;
              const common = category ? COMMON[category].find((c) => targets.some((t) => t.ext === c)) : undefined;
              const fallback = targets.find((t) => t.ext === common) ?? targets.find((t) => t.category === category) ?? targets[0];
              return {
                id: crypto.randomUUID(),
                path,
                name: fileName,
                category,
                targets,
                target: targets.some((t) => t.ext === preferred) ? (preferred ?? null) : (fallback?.ext ?? null),
                engine: null,
                settings: options.defaultSettings?.(category) ?? DEFAULT_SETTINGS,
                status: "idle",
                progress: null,
                error: null,
                outputs: [],
              };
            }),
          ],
        })),
      addArchive: (zipPath, extracted) => {
        const safe = new Set(safeEntries(extracted.map((file) => file.name)));
        const files = extracted.filter((file) => safe.has(file.name));
        const kind = classifyZip(files.map((file) => file.name));
        if (kind.kind === "dash") {
          const manifest = files.find((file) => file.name === kind.manifest);
          if (manifest) get().add([manifest.path], () => manifest.name);
          return;
        }
        const known = files.filter((file) => targetsFor(extensionOf(file.name)).length > 0);
        if (kind.kind === "mixed") {
          const names = new Map(known.map((file) => [file.path, file.name.split("/").at(-1) ?? file.name]));
          get().add([...names.keys()], (path) => names.get(path) ?? path);
          return;
        }
        const engine = kind.kind === "sequence" ? "magick" : kind.engine;
        const targets = archiveTargets(files, engine, kind.kind === "sequence");
        set((state) => ({
          items: [
            ...state.items,
            {
              id: crypto.randomUUID(),
              path: zipPath,
              name: baseName(zipPath),
              category: "archive",
              targets,
              target: targets[0]?.ext ?? null,
              engine: null,
              settings: options.defaultSettings?.("archive") ?? DEFAULT_SETTINGS,
              status: "idle",
              progress: null,
              error: null,
              outputs: [],
              files,
            },
          ],
        }));
      },
      setTarget: (id, target) => patch(id, { target, status: "idle", outputs: [], error: null }),
      setAllTargets: (target) =>
        set((state) => ({
          items: state.items.map((item) =>
            !running.has(item.id) && item.targets.some((t) => t.ext === target)
              ? { ...item, target, status: "idle", outputs: [], error: null }
              : item,
          ),
        })),
      setEngine: (id, engine) => patch(id, { engine }),
      setSettings: (id, settings) => patch(id, { settings }),
      convert: run,
      convertAll: async () => {
        await Promise.all(get().items.filter((item) => item.status !== "done").map((item) => run(item.id)));
      },
      stopAll: () => running.forEach((controller) => controller.abort()),
      remove: (id) => {
        running.get(id)?.abort();
        set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
      },
      clear: (which) => {
        const gone = get().items.filter((item) => which === "all" || item.status === which);
        gone.forEach((item) => running.get(item.id)?.abort());
        set((state) => ({ items: state.items.filter((item) => !gone.includes(item)) }));
      },
    };
  });
}

export type Queue = ReturnType<typeof createQueue>;
