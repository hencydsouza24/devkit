import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

const EDITABLE = "input, textarea, [contenteditable]";

export function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

/** Native window chrome: marks the page (the `native:` CSS variant), hides web-only menus, then shows the window. */
export function setupNative(): void {
  if (!isTauri()) return;
  document.documentElement.dataset.native = "";
  // Keep the system text menu in editors; anywhere else a web page's menu is out of place.
  document.addEventListener("contextmenu", (event) => {
    if (!(event.target instanceof Element && event.target.closest(EDITABLE))) event.preventDefault();
  });
  // The window starts hidden so there is no blank flash; Rust shows it after 3 s if this fails.
  setTimeout(() => void getCurrentWindow().show().catch(() => {}), 50);
}

/** Runs `run` when a native menu item sends `name`. Returns the unsubscribe function. */
export function onNativeEvent(name: string, run: () => void): () => void {
  if (!isTauri()) return () => {};
  const subscription = listen(name, run);
  return () => void subscription.then((unlisten) => unlisten());
}
