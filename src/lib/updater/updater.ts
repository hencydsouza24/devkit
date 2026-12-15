import { isTauri } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";

export type { Update };

export async function checkForUpdate(): Promise<Update | null> {
  if (!isTauri()) return null;
  return check();
}

/** Same path as the menu item, so the one banner reports the result. */
export function requestUpdateCheck(): void {
  if (isTauri()) void emit("check-for-updates");
}

/** The "Check for Updates…" menu item. Returns the unsubscribe. */
export function onCheckRequested(run: () => void): () => void {
  if (!isTauri()) return () => {};
  const subscription = listen("check-for-updates", run);
  return () => void subscription.then((unlisten) => unlisten());
}

export async function installUpdate(
  update: Update,
  onEvent: (event: DownloadEvent) => void,
): Promise<void> {
  await update.downloadAndInstall(onEvent);
}

export function restartApp(): Promise<void> {
  return relaunch();
}
