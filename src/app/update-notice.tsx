import { useUpdater } from "@/lib/updater/use-updater";
import { UpdateBanner } from "@/ui/molecules/update-banner/update-banner";

export function UpdateNotice() {
  const { state, check, install, restart, dismiss } = useUpdater();
  if (state.phase === "idle") return null;
  return (
    <UpdateBanner
      state={state.phase}
      version={"version" in state ? state.version : undefined}
      percent={state.phase === "downloading" ? state.percent : null}
      message={"message" in state ? state.message : undefined}
      onCheck={check}
      onInstall={install}
      onRestart={restart}
      onDismiss={dismiss}
    />
  );
}
