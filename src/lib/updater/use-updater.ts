import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toPercent } from "./progress";
import { checkForUpdate, installUpdate, onCheckRequested, restartApp } from "./updater";
import { errorMessage, updaterState, type Asked, type Install } from "./updater-state";

export type { UpdaterState } from "./updater-state";

/** An app left open should still hear about a release. */
const RECHECK_MS = 6 * 60 * 60 * 1000;

export function useUpdater() {
  const [install, setInstall] = useState<Install>({ status: "idle" });
  const [asked, setAsked] = useState<Asked>({ status: "no" });
  const [dismissed, setDismissed] = useState(false);

  const { data: update = null, refetch } = useQuery({
    queryKey: ["app-update"],
    queryFn: checkForUpdate,
    staleTime: Infinity,
    refetchInterval: RECHECK_MS,
    refetchIntervalInBackground: true,
    retry: false,
  });

  async function check() {
    setDismissed(false);
    setAsked({ status: "checking" });
    const result = await refetch();
    setAsked(
      result.isError ? { status: "failed", message: errorMessage(result.error) } : { status: "answered" },
    );
  }

  useEffect(
    () => onCheckRequested(() => void check()),
    // `check` only uses stable functions, so one subscription serves the app's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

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
      setInstall({ status: "failed", message: errorMessage(error) });
    }
  }

  return {
    state: updaterState(update?.version ?? null, install, asked, dismissed),
    check: () => void check(),
    install: () => void startInstall(),
    restart: () => void restartApp(),
    dismiss: () => setDismissed(true),
  };
}
