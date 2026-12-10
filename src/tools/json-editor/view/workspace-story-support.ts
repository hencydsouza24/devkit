import { FileError } from "@/lib/files/files";
import type { DocumentRepository } from "@/lib/storage/documents";
import type { FilesPort } from "@/tools/json-editor/file-actions";
import { sha256Hex } from "@/tools/json-editor/logic/content";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import { createRuntime, type WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { useStatusStore } from "@/app/shell/status-store";

export type Disk = Record<string, string>;

let dropHandler: ((paths: string[]) => void) | undefined;
let lastRuntime: WorkspaceRuntime | undefined;

export const getDropHandler = () => dropHandler;
export const getRuntime = () => lastRuntime;

export function fakeFiles(disk: Disk, overrides: Partial<FilesPort> = {}): FilesPort {
  return {
    pickFileToOpen: async () => null,
    pickFileToSave: async () => null,
    loadFile: async (path) => {
      const text = disk[path];
      if (text === undefined) {
        throw new FileError("unreadable", new Error("No such file or directory (os error 2)"));
      }
      return { path, text, hash: await sha256Hex(text), hadBom: false };
    },
    saveFile: async (path, text) => {
      disk[path] = text;
      return sha256Hex(text);
    },
    fileHash: async (path) => (disk[path] === undefined ? null : sha256Hex(disk[path])),
    onFilesDropped: async (handler) => {
      dropHandler = handler;
      return () => {
        dropHandler = undefined;
      };
    },
    ...overrides,
  };
}

export interface HarnessProps {
  persistent?: boolean;
  documents?: DocumentRepository;
  autosaveDelayMs?: number;
  /** What the Open dialog returns. */
  pickPath?: string | null;
  disk?: Disk;
  recent?: string[];
  setup?: (runtime: WorkspaceRuntime) => Promise<void>;
  compareDelayMs?: number;
}

export async function createStoryRuntime({
  persistent = true,
  disk = {},
  recent = [],
  setup,
  documents = createMemoryDocumentRepository(),
  autosaveDelayMs,
  pickPath = null,
}: HarnessProps): Promise<WorkspaceRuntime> {
  const recentFiles = createMemoryRecentFilesRepository();
  // Added in order, so the last one is the most recent.
  await Promise.all(recent.map((path) => recentFiles.add(path)));
  const runtime = await createRuntime({
    documents,
    autosaveDelayMs,
    workspaceState: createMemoryWorkspaceStateRepository(),
    recentFiles,
    files: fakeFiles(disk, { pickFileToOpen: async () => pickPath }),
    persistent,
  });
  lastRuntime = runtime;
  await setup?.(runtime);
  return runtime;
}


export function resetHarness(): void {
  useStatusStore.setState({ items: [] });
  dropHandler = undefined;
  lastRuntime = undefined;
}

export const LEFT = "Left JSON editor";
export const RIGHT = "Right JSON editor";
