import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";

export type { Update };

export async function checkForUpdate(): Promise<Update | null> {
  if (!isTauri()) return null;
  return check();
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
