import { useDeferredValue, useEffect, useMemo } from "react";
import { useStore } from "zustand";
import { useStatusStore } from "@/app/shell/status-store";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { buildStatusItems } from "@/tools/json-editor/view/status-items";

export interface StatusReporterProps {
  runtime: WorkspaceRuntime;
  documentId: string | null;
}

/** Publishes the focused document's state to the shell's status strip. Renders nothing. */
export function StatusReporter({ runtime, documentId }: StatusReporterProps) {
  const doc = useStore(runtime.documentsStore, (state) =>
    documentId === null ? undefined : state.documents[documentId],
  );
  const setItems = useStatusStore((state) => state.setItems);
  // Parsing a large document must not hold up typing, so the text lags one render behind.
  const text = useDeferredValue(doc?.text ?? "");
  const present = doc !== undefined;
  const kind = doc?.kind ?? "scratch";
  const dirty = doc?.dirty ?? false;
  const tooLargeToStore = doc?.tooLargeToStore ?? false;
  const { persistent } = runtime;

  const items = useMemo(
    () =>
      buildStatusItems(
        present ? { text, kind, dirty, tooLargeToStore } : null,
        persistent,
      ),
    [present, text, kind, dirty, tooLargeToStore, persistent],
  );

  useEffect(() => {
    setItems(items);
    return () => setItems([]);
  }, [items, setItems]);

  return null;
}
