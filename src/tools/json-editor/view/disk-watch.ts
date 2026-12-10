import type { FilesPort } from "@/tools/json-editor/file-actions";
import type { DocumentsStore } from "@/tools/json-editor/store/documents-store";
import { resolveDiskChange } from "@/tools/json-editor/store/disk-sync";

export interface DiskConflict {
  documentId: string;
  name: string;
  sourcePath: string;
  diskHash: string;
}

export interface DiskWatchDeps {
  documentsStore: DocumentsStore;
  files: Pick<FilesPort, "fileHash" | "loadFile">;
  sha256: (text: string) => Promise<string>;
  acknowledgedHashes: Map<string, string>;
  onMissingChange: (documentId: string, missing: boolean) => void;
  onConflict: (conflict: DiskConflict) => void;
  onError?: (error: unknown) => void;
}

export async function reloadFromDisk(
  deps: Pick<DiskWatchDeps, "documentsStore" | "files" | "onMissingChange">,
  documentId: string,
  sourcePath: string,
): Promise<void> {
  const loaded = await deps.files.loadFile(sourcePath);
  deps.onMissingChange(documentId, false);
  await deps.documentsStore.getState().setText(documentId, loaded.text);
  await deps.documentsStore.getState().markSaved(documentId, {
    sourcePath,
    baseHash: loaded.hash,
  });
}

export async function checkOpenFilesOnDisk(deps: DiskWatchDeps): Promise<void> {
  const docs = Object.values(deps.documentsStore.getState().documents);
  for (const doc of docs) {
    if (doc.kind !== "file" || doc.sourcePath === null || doc.baseHash === null) continue;
    const sourcePath = doc.sourcePath;
    const baseHash = doc.baseHash;

    let diskHash: string | null;
    try {
      diskHash = await deps.files.fileHash(sourcePath);
    } catch (error) {
      deps.onError?.(error);
      continue;
    }

    if (diskHash === null) {
      deps.onMissingChange(doc.id, true);
      continue;
    }

    deps.onMissingChange(doc.id, false);
    if (deps.acknowledgedHashes.get(doc.id) === diskHash) continue;

    const draftHash = await deps.sha256(doc.text);
    const action = resolveDiskChange({ baseHash, draftHash, diskHash });

    if (action === "in-sync") continue;

    if (action === "reload") {
      try {
        const loaded = await deps.files.loadFile(sourcePath);
        const current = deps.documentsStore.getState().documents[doc.id];
        if (current && current.text === doc.text) {
          await deps.documentsStore.getState().setText(doc.id, loaded.text);
          await deps.documentsStore.getState().markSaved(doc.id, {
            sourcePath,
            baseHash: loaded.hash,
          });
        }
      } catch (error) {
        deps.onError?.(error);
      }
      continue;
    }

    deps.onConflict({
      documentId: doc.id,
      name: doc.name,
      sourcePath,
      diskHash,
    });
  }
}
