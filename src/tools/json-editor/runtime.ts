import type { DocumentRepository } from "@/lib/storage/documents";
import type { RecentFilesRepository } from "@/lib/storage/recent-files";
import type { WorkspaceStateRepository } from "@/lib/storage/workspace-state";
import {
  createTextActions,
  type TextActions,
} from "@/tools/json-editor/actions";
import {
  createFileActions,
  type FileActions,
  type FilesPort,
} from "@/tools/json-editor/file-actions";
import { createSettingsStore, type SettingsStore } from "@/tools/json-editor/settings";
import { startPersistence, type Persistence } from "@/tools/json-editor/store/persistence";
import { createWorkspaceOps, type WorkspaceOps } from "@/tools/json-editor/workspace-ops";

export interface RuntimeInput {
  documents: DocumentRepository;
  workspaceState: WorkspaceStateRepository;
  recentFiles: RecentFilesRepository;
  files: FilesPort;
  /** False when the repositories are in-memory stand-ins for an unavailable database. */
  persistent: boolean;
  onError?: (error: unknown) => void;
}

export interface WorkspaceRuntime extends Persistence {
  library: DocumentRepository;
  recentFiles: RecentFilesRepository;
  files: FilesPort;
  settings: SettingsStore;
  persistent: boolean;
  ops: WorkspaceOps;
  fileActions: FileActions;
  textActions: TextActions;
}

/** Wires stores, autosaver and actions onto a set of repositories. Needs no Tauri. */
export async function createRuntime(input: RuntimeInput): Promise<WorkspaceRuntime> {
  const { documents, workspaceState, recentFiles, files, persistent, onError } = input;
  const [persistence, settings] = await Promise.all([
    startPersistence({
      documents,
      workspaceState,
      onError: onError && ((_id, error) => onError(error)),
    }),
    createSettingsStore(workspaceState, onError),
  ]);
  const ops = createWorkspaceOps({ ...persistence, repository: documents });
  return {
    ...persistence,
    library: documents,
    recentFiles,
    files,
    settings,
    persistent,
    ops,
    fileActions: createFileActions({
      documentsStore: persistence.documentsStore,
      repository: documents,
      recentFiles,
      files,
      ops,
      getSaveFormat: () => settings.getState().saveFormat,
    }),
    textActions: createTextActions(persistence.documentsStore),
  };
}
