import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toPercent } from "./progress";
import { checkForUpdate, installUpdate, restartApp } from "./updater";

export type UpdaterState =
  | { phase: "idle" }
  | { phase: "available"; version: string }
  | { phase: "downloading"; version: string; percent: number | null }
  | { phase: "ready"; version: string }
  | { phase: "error"; version: string; message: string };

type Install =
  | { status: "idle" }
  | { status: "downloading"; percent: number | null }
  | { status: "done" }
  | { status: "failed"; message: string };

export function useUpdater() {
  const [install, setInstall] = useState<Install>({ status: "idle" });
  const [dismissed, setDismissed] = useState(false);

  const { data: update = null } = useQuery({
    queryKey: ["app-update"],
    queryFn: checkForUpdate,
    staleTime: Infinity,
    retry: false,
  });

  async function startInstall() {
    if (!update) return;
    let total: number | undefined;
    let downloaded = 0;
    setInstall({ status: "downloading", percent: null });
    try {
      await installUpdate(update, (event) => {
        if (event.event === "Started") total = event.data.contentLength;
        if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setInstall({ status: "downloading", percent: toPercent(downloaded, total) });
        }
      });
      setInstall({ status: "done" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Update failed";
      setInstall({ status: "failed", message });
    }
  }

  let state: UpdaterState = { phase: "idle" };
  if (update && !dismissed) {
    const version = update.version;
    switch (install.status) {
      case "idle":
        state = { phase: "available", version };
        break;
      case "downloading":
        state = { phase: "downloading", version, percent: install.percent };
        break;
      case "done":
        state = { phase: "ready", version };
        break;
      case "failed":
        state = { phase: "error", version, message: install.message };
        break;
    }
  }

  return {
    state,
    install: () => void startInstall(),
    restart: () => void restartApp(),
    dismiss: () => setDismissed(true),
  };
}
