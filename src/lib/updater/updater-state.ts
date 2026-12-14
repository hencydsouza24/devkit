export type UpdaterState =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "current" }
  | { phase: "check-failed"; message: string }
  | { phase: "available"; version: string }
  | { phase: "downloading"; version: string; percent: number | null }
  | { phase: "ready"; version: string }
  | { phase: "error"; version: string; message: string };

export type Install =
  | { status: "idle" }
  | { status: "downloading"; percent: number | null }
  | { status: "done" }
  | { status: "failed"; message: string };

/** A check the user asked for; the automatic ones stay silent unless they find something. */
export type Asked = { status: "no" } | { status: "checking" } | { status: "answered" } | { status: "failed"; message: string };

export function errorMessage(error: unknown): string {
  // Tauri commands reject with plain strings.
  return error instanceof Error ? error.message : String(error);
}

export function updaterState(
  version: string | null,
  install: Install,
  asked: Asked,
  dismissed: boolean,
): UpdaterState {
  // An install in progress or finished outranks whatever a later check says.
  if (version !== null) {
    if (install.status === "downloading") return { phase: "downloading", version, percent: install.percent };
    if (install.status === "done") return { phase: "ready", version };
  }
  if (asked.status === "checking") return { phase: "checking" };
  if (dismissed) return { phase: "idle" };
  if (asked.status === "failed") return { phase: "check-failed", message: asked.message };
  if (version !== null) {
    return install.status === "failed"
      ? { phase: "error", version, message: install.message }
      : { phase: "available", version };
  }
  return asked.status === "answered" ? { phase: "current" } : { phase: "idle" };
}
