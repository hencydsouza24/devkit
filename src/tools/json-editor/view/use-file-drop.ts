import { useEffect, useEffectEvent } from "react";
import type { FilesPort } from "@/tools/json-editor/file-actions";

/** Listens for files dropped onto the window while mounted. */
export function useFileDrop(
  files: FilesPort,
  onDrop: (paths: string[]) => void,
  onUnavailable: (error: unknown) => void,
): void {
  const handleDrop = useEffectEvent(onDrop);
  const reportUnavailable = useEffectEvent(onUnavailable);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    // The adapter can also throw before returning a promise (outside the Tauri webview).
    async function listen() {
      try {
        const unlisten = await files.onFilesDropped((paths) => handleDrop(paths));
        if (cancelled) unlisten();
        else stop = unlisten;
      } catch (error) {
        reportUnavailable(error);
      }
    }
    void listen();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [files]);
}
