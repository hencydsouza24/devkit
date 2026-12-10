import { detectSaveStyle, type SaveStyle } from "@/lib/files/format-policy";
import { isNotFoundError } from "@/lib/files/errors";
import type { FileError, LoadedFile } from "@/lib/files/files";
import type { DocumentRepository } from "@/lib/storage/documents";
import type { RecentFilesRepository } from "@/lib/storage/recent-files";
import {
  effectiveSaveStyle,
  serializeForSave,
  type SaveFormat,
} from "@/tools/json-editor/actions";
import { byteLength, checkSize } from "@/tools/json-editor/logic/content";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DocumentsStore } from "@/tools/json-editor/store/documents-store";
import type { PanelRef } from "@/tools/json-editor/store/layout-edit";
import type { WorkspaceOps } from "@/tools/json-editor/workspace-ops";

/** The slice of `@/lib/files/files` this tool uses, so tests and stories can fake the disk. */
export interface FilesPort {
  pickFileToOpen(): Promise<string | null>;
  pickFileToSave(suggestedName: string): Promise<string | null>;
  loadFile(path: string): Promise<LoadedFile>;
  saveFile(path: string, text: string, options?: { bom?: boolean }): Promise<string>;
  fileHash(path: string): Promise<string | null>;
  onFilesDropped(handler: (paths: string[]) => void): Promise<() => void>;
}

export type OpenFileResult =
  | { ok: true; documentId: string }
  | {
      ok: false;
      reason: "missing" | "not-utf8" | "too-large" | "unreadable" | "failed";
      message: string;
    };

export type SaveResult =
  | { status: "saved"; path: string }
  | { status: "cancelled" }
  /** The file changed on disk since it was loaded; call again with `overwrite: true` to proceed. */
  | { status: "conflict" }
  | { status: "error"; message: string };

export interface FileActionsDeps {
  documentsStore: DocumentsStore;
  repository: DocumentRepository;
  recentFiles: RecentFilesRepository;
  files: FilesPort;
  ops: Pick<WorkspaceOps, "showDocument" | "showDocumentInNewTab">;
  getSaveFormat(): SaveFormat;
}

export interface SaveStylesState {
  styles: Record<string, SaveStyle>;
}

export interface FileActions {
  /** How each loaded or saved file document is written on disk; session only, never stored. */
  saveStyles: StoreApi<SaveStylesState>;
  openFileInPanel(ref: PanelRef, path: string): Promise<OpenFileResult>;
  openFileInNewTab(path: string): Promise<OpenFileResult>;
  saveDocument(
    documentId: string,
    options: { as: boolean; overwrite?: boolean },
  ): Promise<SaveResult>;
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isFileError(error: unknown): error is FileError {
  return error instanceof Error && error.name === "FileError";
}

function openFailure(path: string, error: unknown): OpenFileResult {
  const name = baseName(path);
  if (isFileError(error)) {
    if (error.reason === "not-utf8") {
      return { ok: false, reason: "not-utf8", message: `“${name}” is not valid UTF-8 text, so it was not opened.` };
    }
    if (error.reason === "too-large") {
      return { ok: false, reason: "too-large", message: `“${name}” is over the 100 MB limit for opening.` };
    }
    if (isNotFoundError(error.cause)) {
      return {
        ok: false,
        reason: "missing",
        message: `“${name}” no longer exists. Removed from recent files.`,
      };
    }
    return { ok: false, reason: "unreadable", message: `“${name}” could not be read.` };
  }
  return { ok: false, reason: "failed", message: `Could not open “${name}”: ${reason(error)}` };
}

export function createFileActions(deps: FileActionsDeps): FileActions {
  const { documentsStore, repository, recentFiles, files, ops } = deps;
  const live = (id: string) => documentsStore.getState().documents[id];
  const saveStyles = createStore<SaveStylesState>()(() => ({ styles: {} }));

  function recordStyle(documentId: string, style: SaveStyle): void {
    saveStyles.setState((state) => ({ styles: { ...state.styles, [documentId]: style } }));
  }

  async function remember(path: string): Promise<void> {
    await recentFiles.add(path).catch(() => undefined);
  }

  async function createFileDocument(path: string): Promise<string> {
    const loaded = await files.loadFile(path);
    const tooLarge = !checkSize(byteLength(loaded.text), "autosave").allowed;
    const record = await repository.create({
      name: baseName(path),
      kind: "file",
      content: tooLarge ? "" : loaded.text,
      sourcePath: path,
      baseHash: loaded.hash,
    });
    await documentsStore.getState().openFromRecord(record);
    if (tooLarge) await documentsStore.getState().setText(record.id, loaded.text);
    recordStyle(record.id, detectSaveStyle(loaded.text, loaded.hadBom));
    return record.id;
  }

  async function open(
    path: string,
    place: (documentId: string) => Promise<{ ok: true } | { ok: false; message: string }>,
  ): Promise<OpenFileResult> {
    let documentId: string;
    try {
      documentId = await createFileDocument(path);
    } catch (error) {
      const failure = openFailure(path, error);
      if (!failure.ok && failure.reason === "missing") {
        await recentFiles.remove(path).catch(() => undefined);
      }
      return failure;
    }
    const placed = await place(documentId);
    if (!placed.ok) return { ok: false, reason: "failed", message: placed.message };
    await remember(path);
    return { ok: true, documentId };
  }

  async function hasChangedOnDisk(path: string, baseHash: string): Promise<boolean> {
    try {
      const onDisk = await files.fileHash(path);
      return onDisk !== null && onDisk !== baseHash;
    } catch (error) {
      if (isFileError(error)) return true;
      throw error;
    }
  }

  return {
    saveStyles,
    openFileInPanel: (ref, path) => open(path, (id) => ops.showDocument(ref, id)),
    openFileInNewTab: (path) => open(path, (id) => ops.showDocumentInNewTab(id)),

    async saveDocument(documentId, { as, overwrite = false }) {
      const doc = live(documentId);
      if (!doc) return { status: "error", message: "Document is not open" };
      const failed = (error: unknown): SaveResult => ({
        status: "error",
        message: `Could not save “${doc.name}”: ${reason(error)}`,
      });
      try {
        const path = !as && doc.sourcePath !== null ? doc.sourcePath : await files.pickFileToSave(doc.name);
        if (path === null) return { status: "cancelled" };
        const sameFile = path === doc.sourcePath;
        if (sameFile && doc.baseHash !== null && !overwrite) {
          if (await hasChangedOnDisk(path, doc.baseHash)) return { status: "conflict" };
        }
        const style = effectiveSaveStyle(saveStyles.getState().styles[documentId], doc);
        const written = serializeForSave(doc.text, deps.getSaveFormat(), style);
        const hash = await files.saveFile(path, written, { bom: style.hadBom });
        // Show what was written, unless the user kept typing while it was being written.
        if (live(documentId)?.text === doc.text && written !== doc.text) {
          await documentsStore.getState().setText(documentId, written);
        }
        if (!sameFile && doc.kind === "scratch") documentsStore.getState().rename(documentId, baseName(path));
        await documentsStore.getState().markSaved(documentId, { sourcePath: path, baseHash: hash });
        recordStyle(documentId, detectSaveStyle(written, style.hadBom));
        await remember(path);
        return { status: "saved", path };
      } catch (error) {
        return failed(error);
      }
    },
  };
}
