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
import { createCompareOptionsStore, type CompareOptionsStore } from "@/tools/json-editor/compare-options";
import { createSettingsStore, type SettingsStore } from "@/tools/json-editor/settings";
import { createMergeUndoStore, type MergeUndoStore } from "@/tools/json-editor/store/merge-undo-store";
import { startPersistence, type Persistence } from "@/tools/json-editor/store/persistence";
import { createSaveHealthStore, type SaveHealthStore } from "@/tools/json-editor/store/save-health";
import { createWorkspaceOps, type WorkspaceOps } from "@/tools/json-editor/workspace-ops";

export interface RuntimeInput {
  documents: DocumentRepository;
  workspaceState: WorkspaceStateRepository;
  recentFiles: RecentFilesRepository;
  files: FilesPort;
  /** False when the repositories are in-memory stand-ins for an unavailable database. */
  persistent: boolean;
  onError?: (error: unknown) => void;
  /** Debounce before an edit is saved to the library; tests shorten it. */
  autosaveDelayMs?: number;
}

export interface WorkspaceRuntime extends Persistence {
  library: DocumentRepository;
  recentFiles: RecentFilesRepository;
  files: FilesPort;
  settings: SettingsStore;
  /** The compare view and the text diff options, persisted. */
  compareOptions: CompareOptionsStore;
  /** Undo history of text merges, per tab. */
  mergeUndo: MergeUndoStore;
  /** Which documents the library failed to save; the UI shows a notice while any do. */
  saveHealth: SaveHealthStore;
  persistent: boolean;
  ops: WorkspaceOps;
  fileActions: FileActions;
  textActions: TextActions;
}

/** Wires stores, autosaver and actions onto a set of repositories. Needs no Tauri. */
export async function createRuntime(input: RuntimeInput): Promise<WorkspaceRuntime> {
  const { documents, workspaceState, recentFiles, files, persistent, onError } = input;
  const saveHealth = createSaveHealthStore();
  const [persistence, settings, compareOptions] = await Promise.all([
    startPersistence({
      documents,
      workspaceState,
      delayMs: input.autosaveDelayMs,
      onError: (id, error) => {
        saveHealth.getState().record({ type: "failed", id });
        onError?.(error);
      },
      onSaved: (id) => saveHealth.getState().record({ type: "saved", id }),
    }),
    createSettingsStore(workspaceState, onError),
    createCompareOptionsStore(workspaceState, onError),
  ]);
  const ops = createWorkspaceOps({ ...persistence, repository: documents });
  return {
    ...persistence,
    library: documents,
    recentFiles,
    files,
    settings,
    compareOptions,
    mergeUndo: createMergeUndoStore(persistence.tabsStore),
    saveHealth,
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
