import {
  fileHash,
  loadFile,
  onFilesDropped,
  pickFileToOpen,
  pickFileToSave,
  saveFile,
} from "@/lib/files/files";
import { createTauriDb, type Db } from "@/lib/storage/client";
import { createDocumentRepository } from "@/lib/storage/documents";
import { createRecentFilesRepository } from "@/lib/storage/recent-files";
import { createWorkspaceStateRepository } from "@/lib/storage/workspace-state";
import type { FilesPort } from "@/tools/json-editor/file-actions";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import { createRuntime, type WorkspaceRuntime } from "@/tools/json-editor/runtime";

const tauriFiles: FilesPort = {
  pickFileToOpen,
  pickFileToSave,
  loadFile,
  saveFile,
  fileHash,
  onFilesDropped,
};

export interface BootstrapDeps {
  openDb?: () => Promise<Db>;
  files?: FilesPort;
}

function reportError(error: unknown): void {
  console.error("devkit JSON tool:", error);
}

/**
 * Opens the library database and restores the workspace. If the database is
 * unavailable the tool still works on in-memory repositories (`persistent` is
 * false and the UI says so). It does not retry.
 */
export async function bootstrap(deps: BootstrapDeps = {}): Promise<WorkspaceRuntime> {
  const { openDb = createTauriDb, files = tauriFiles } = deps;
  try {
    const db = await openDb();
    return await createRuntime({
      documents: createDocumentRepository(db),
      workspaceState: createWorkspaceStateRepository(db),
      recentFiles: createRecentFilesRepository(db),
      files,
      persistent: true,
      onError: reportError,
    });
  } catch (error) {
    reportError(error);
    return createRuntime({
      documents: createMemoryDocumentRepository(),
      workspaceState: createMemoryWorkspaceStateRepository(),
      recentFiles: createMemoryRecentFilesRepository(),
      files,
      persistent: false,
      onError: reportError,
    });
  }
}

let shared: Promise<WorkspaceRuntime> | undefined;

/** One runtime for the whole session: leaving the tool and coming back keeps its tabs. */
export function getRuntime(): Promise<WorkspaceRuntime> {
  shared ??= bootstrap();
  return shared;
}
