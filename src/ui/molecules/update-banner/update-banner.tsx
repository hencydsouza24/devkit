import { Progress } from "@base-ui/react/progress";
import { Button } from "@/ui/atoms/button/button";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";

export type UpdateBannerState =
  | "checking"
  | "current"
  | "check-failed"
  | "available"
  | "downloading"
  | "ready"
  | "error";

export interface UpdateBannerProps {
  state: UpdateBannerState;
  /** Set from "available" on. */
  version?: string;
  percent?: number | null;
  message?: string;
  onCheck: () => void;
  onInstall: () => void;
  onRestart: () => void;
  onDismiss: () => void;
}

export function UpdateBanner({
  state,
  version,
  percent = null,
  message,
  onCheck,
  onInstall,
  onRestart,
  onDismiss,
}: UpdateBannerProps) {
  return (
    <div
      role="status"
      className="flex animate-enter items-center gap-4 border-b border-rule bg-panel px-7 py-2.5 text-sm"
    >
      {state === "checking" && <StatusBadge status="pending" label="Checking for updates" />}
      {state === "current" && (
        <>
          <StatusBadge status="valid" label="devkit is up to date" />
          <Button className="ml-auto" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        </>
      )}
      {state === "check-failed" && (
        <>
          <StatusBadge status="error" label={`Could not check for updates: ${message}`} />
          <Button className="ml-auto" variant="secondary" onClick={onCheck}>
            Try again
          </Button>
          <Button variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        </>
      )}
      {state === "available" && (
        <>
          <span>
            devkit <strong className="font-bold">{version}</strong> is available.
          </span>
          <Button className="ml-auto" onClick={onInstall}>
            Update now
          </Button>
          <Button variant="ghost" onClick={onDismiss}>
            Later
          </Button>
        </>
      )}
      {state === "downloading" && (
        <>
          <StatusBadge status="pending" label={`Downloading ${version}`} />
          <Progress.Root value={percent} aria-label="Update download progress" className="ml-auto w-56">
            <Progress.Track className="h-1.5 overflow-hidden rounded-full bg-rule">
              <Progress.Indicator className="h-full bg-accent transition-[width] duration-150" />
            </Progress.Track>
          </Progress.Root>
          <span className="w-10 text-right font-mono text-xs text-ink-muted">
            {percent === null ? "…" : `${percent}%`}
          </span>
        </>
      )}
      {state === "ready" && (
        <>
          <StatusBadge status="valid" label={`${version} installed`} />
          <Button className="ml-auto" onClick={onRestart}>
            Restart to finish
          </Button>
        </>
      )}
      {state === "error" && (
        <>
          <StatusBadge status="error" label={message ?? "Update failed"} />
          <Button className="ml-auto" variant="secondary" onClick={onInstall}>
            Try again
          </Button>
          <Button variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        </>
      )}
    </div>
  );
}
