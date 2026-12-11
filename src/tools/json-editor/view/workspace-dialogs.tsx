import { ConfirmDialog } from "@/ui/molecules/confirm-dialog/confirm-dialog";

export type PendingDialog = { open: boolean; proceed(): void; cancel?(): void } & (
  | { kind: "discard"; names: string[] }
  | { kind: "overwrite"; name: string }
  | { kind: "disk-conflict"; name: string }
);

export interface WorkspaceDialogsProps {
  pending: PendingDialog | null;
  onResolve(confirmed: boolean): void;
}

// The content stays after `open` turns false so the dialog does not flash empty while it closes.
export function WorkspaceDialogs({ pending, onResolve }: WorkspaceDialogsProps) {
  const discard = pending?.kind === "discard" ? pending : null;
  const overwrite = pending?.kind === "overwrite" ? pending : null;
  const diskConflict = pending?.kind === "disk-conflict" ? pending : null;
  return (
    <>
      <ConfirmDialog
        open={discard?.open === true}
        title={`Close “${discard?.names.join(", ") ?? ""}”?`}
        description="Closing discards this text: it is not saved in the library. Save it to a file first?"
        confirmLabel="Close anyway"
        destructive
        onCancel={() => onResolve(false)}
        onConfirm={() => onResolve(true)}
      />
      <ConfirmDialog
        open={overwrite?.open === true}
        title="File changed on disk"
        description={`“${overwrite?.name ?? ""}” was changed outside devkit after you opened it. Overwriting replaces those changes with your text.`}
        confirmLabel="Overwrite"
        destructive
        onCancel={() => onResolve(false)}
        onConfirm={() => onResolve(true)}
      />
      <ConfirmDialog
        open={diskConflict?.open === true}
        title={`“${diskConflict?.name ?? ""}” changed on disk`}
        description="The file on disk was modified outside devkit while you have unsaved edits. Reload from disk or keep your draft?"
        confirmLabel="Reload from disk"
        cancelLabel="Keep my draft"
        destructive
        onCancel={() => onResolve(false)}
        onConfirm={() => onResolve(true)}
      />
    </>
  );
}
