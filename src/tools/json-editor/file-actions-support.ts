import { vi } from "vitest";
import { FileError } from "@/lib/files/files";
import type { DocumentRepository } from "@/lib/storage/documents";
import type { RecentFilesRepository } from "@/lib/storage/recent-files";
import type { SaveFormat } from "@/tools/json-editor/actions";
import {
  createFileActions,
  type FileActions,
  type FilesPort,
} from "@/tools/json-editor/file-actions";
import { sha256Hex } from "@/tools/json-editor/logic/content";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import { startPersistence, type Persistence } from "@/tools/json-editor/store/persistence";
import { createWorkspaceOps } from "@/tools/json-editor/workspace-ops";

export interface Disk {
  [path: string]: string;
}

export interface Harness extends Persistence {
  repository: DocumentRepository;
  recent: RecentFilesRepository;
  disk: Disk;
  boms: Set<string>;
  files: { [K in keyof FilesPort]: ReturnType<typeof vi.fn> } & FilesPort;
  actions: FileActions;
  format: { current: SaveFormat };
}

export async function setup(initial: Disk = {}): Promise<Harness> {
  const repository = createMemoryDocumentRepository();
  const recent = createMemoryRecentFilesRepository();
  const persistence = await startPersistence({
    documents: repository,
    workspaceState: createMemoryWorkspaceStateRepository(),
    delayMs: 60_000,
  });
  const disk: Disk = { ...initial };
  const boms = new Set<string>();
  const files = {
    pickFileToOpen: vi.fn(async () => null as string | null),
    pickFileToSave: vi.fn(async () => null as string | null),
    loadFile: vi.fn(async (path: string) => {
      const text = disk[path];
      if (text === undefined) {
        throw new FileError("unreadable", new Error("No such file or directory (os error 2)"));
      }
      return { path, text, hash: await sha256Hex(text), hadBom: boms.has(path) };
    }),
    saveFile: vi.fn(async (path: string, text: string) => {
      disk[path] = text;
      return sha256Hex(text);
    }),
    fileHash: vi.fn(async (path: string) => {
      const text = disk[path];
      return text === undefined ? null : sha256Hex(text);
    }),
    onFilesDropped: vi.fn(async () => () => undefined),
  };
  const ops = createWorkspaceOps({ ...persistence, repository });
  const format = { current: "keep" as SaveFormat };
  const actions = createFileActions({
    documentsStore: persistence.documentsStore,
    repository,
    recentFiles: recent,
    files,
    ops,
    getSaveFormat: () => format.current,
  });
  return { ...persistence, repository, recent, disk, boms, files, actions, format };
}

