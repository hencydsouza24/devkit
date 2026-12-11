import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef } from "react";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";

export interface WindowLifecycleHandlers {
  runtime: WorkspaceRuntime;
  onFocusCheck: () => Promise<void>;
  onFlushError?: (error: unknown) => void;
}

/**
 * Flushes pending autosaves on window blur and before window close (in Tauri),
 * and runs the disk-change check on launch and whenever the window regains focus.
 */
export function useWindowLifecycle({
  runtime,
  onFocusCheck,
  onFlushError,
}: WindowLifecycleHandlers): void {
  const focusCheckRef = useRef(onFocusCheck);
  focusCheckRef.current = onFocusCheck;
  const flushErrorRef = useRef(onFlushError);
  flushErrorRef.current = onFlushError;

  useEffect(() => {
    let checking = false;
    let queued = false;

    async function runCheck() {
      if (checking) {
        queued = true;
        return;
      }
      checking = true;
      try {
        do {
          queued = false;
          await focusCheckRef.current();
        } while (queued);
      } finally {
        checking = false;
      }
    }

    void runCheck();

    function handleFocus() {
      void runCheck();
    }

    function handleBlur() {
      void runtime.autosaver.flush().catch((error) => {
        console.error("devkit flush on blur:", error);
      });
    }

    window.addEventListener("focus", handleFocus);
    window.addEventListener("blur", handleBlur);

    let unlistenClose: (() => void) | undefined;
    let active = true;

    if (isTauri()) {
      const appWindow = getCurrentWindow();
      void appWindow
        .onCloseRequested(async (event) => {
          event.preventDefault();
          try {
            await runtime.autosaver.flush();
          } catch (error) {
            console.error("devkit flush on close:", error);
            flushErrorRef.current?.(error);
            return;
          }
          await appWindow.destroy();
        })
        .then((unlisten) => {
          if (active) unlistenClose = unlisten;
          else unlisten();
        })
        .catch((error) => {
          console.error("devkit close listener:", error);
        });
    }

    return () => {
      active = false;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("blur", handleBlur);
      unlistenClose?.();
    };
  }, [runtime]);
}
