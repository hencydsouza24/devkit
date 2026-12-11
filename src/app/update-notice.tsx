import { useUpdater } from "@/lib/updater/use-updater";
import { UpdateBanner } from "@/ui/molecules/update-banner/update-banner";

export function UpdateNotice() {
  const { state, install, restart, dismiss } = useUpdater();
  if (state.phase === "idle") return null;
  return (
    <UpdateBanner
      state={state.phase}
      version={state.version}
      percent={state.phase === "downloading" ? state.percent : null}
      message={state.phase === "error" ? state.message : undefined}
      onInstall={install}
      onRestart={restart}
      onDismiss={dismiss}
    />
  );
}
