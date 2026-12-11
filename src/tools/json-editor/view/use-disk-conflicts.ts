import { useCallback, useRef, useState } from "react";
import { sha256Hex } from "@/tools/json-editor/logic/content";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import {
  checkOpenFilesOnDisk,
  reloadFromDisk,
  type DiskConflict,
} from "@/tools/json-editor/view/disk-watch";
import type { PendingDialog } from "@/tools/json-editor/view/workspace-dialogs";

/** Owns the pending dialog, the disk-change conflict queue and the "missing on disk" set. */
export function useDiskConflicts(runtime: WorkspaceRuntime, onError: (error: unknown) => void) {
  const { files } = runtime;
  const [pending, setPending] = useState<PendingDialog | null>(null);
  const [missingIds, setMissingIds] = useState<ReadonlySet<string>>(() => new Set());
  const acknowledgedHashesRef = useRef<Map<string, string>>(new Map());
  const queueRef = useRef<DiskConflict[]>([]);
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const updateMissing = useCallback((documentId: string, missing: boolean) => {
    setMissingIds((prev) => {
      if (prev.has(documentId) === missing) return prev;
      const next = new Set(prev);
      if (missing) next.add(documentId);
      else next.delete(documentId);
      return next;
    });
  }, []);

  /** Shows the next queued conflict, unless another dialog is already open. */
  const showNextConflict = useCallback(() => {
    setPending((current) => {
      if (current?.open) return current;
      const next = queueRef.current[0];
      if (!next) return current;
      return {
        kind: "disk-conflict",
        open: true,
        name: next.name,
        proceed: () => {
          queueRef.current.shift();
          void reloadFromDisk(
            { documentsStore: runtime.documentsStore, files, onMissingChange: updateMissing },
            next.documentId,
            next.sourcePath,
          )
            .catch((error) => errorRef.current(error))
            .finally(showNextConflict);
        },
        cancel: () => {
          queueRef.current.shift();
          acknowledgedHashesRef.current.set(next.documentId, next.diskHash);
          showNextConflict();
        },
      };
    });
  }, [files, runtime.documentsStore, updateMissing]);

  const onFocusCheck = useCallback(async () => {
    await checkOpenFilesOnDisk({
      documentsStore: runtime.documentsStore,
      files,
      sha256: sha256Hex,
      acknowledgedHashes: acknowledgedHashesRef.current,
      onMissingChange: updateMissing,
      onConflict: (conflict) => {
        const queued = queueRef.current.some((c) => c.documentId === conflict.documentId);
        if (!queued) queueRef.current.push(conflict);
      },
      onError: (error) => console.error("devkit disk watch:", error),
    });
    showNextConflict();
  }, [files, runtime.documentsStore, showNextConflict, updateMissing]);

  /** A successful save settles both the missing flag and any ignored disk version. */
  const markSaved = useCallback(
    (documentId: string) => {
      updateMissing(documentId, false);
      acknowledgedHashesRef.current.delete(documentId);
    },
    [updateMissing],
  );

  return { pending, setPending, missingIds, markSaved, onFocusCheck };
}
