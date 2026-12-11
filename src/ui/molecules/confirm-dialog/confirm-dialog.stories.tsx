import { useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ConfirmDialog, type ConfirmDialogProps } from "./confirm-dialog";

const meta = preview.meta({
  component: ConfirmDialog,
  args: {
    open: true,
    title: "Close unsaved tab?",
    description: "Changes in response.json will be kept in your library.",
    confirmLabel: "Close tab",
    onConfirm: fn(),
    onCancel: fn(),
  },
});

export const Open = meta.story({
  play: async ({ args, userEvent }) => {
    const dialog = await screen.findByRole("alertdialog", { name: "Close unsaved tab?" });
    await expect(dialog).toHaveTextContent("Changes in response.json will be kept");
    await expect(dialog).not.toHaveTextContent("cannot be undone");
    await userEvent.click(screen.getByRole("button", { name: "Close tab" }));
    await expect(args.onConfirm).toHaveBeenCalledOnce();
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
});

export const CancelButton = meta.story({
  args: { cancelLabel: "Keep editing" },
  play: async ({ args, userEvent }) => {
    await screen.findByRole("alertdialog");
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
});

export const EscapeCancels = meta.story({
  play: async ({ args, userEvent }) => {
    await screen.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
});

export const Destructive = meta.story({
  args: {
    title: "Delete config.json?",
    description: "The document is removed from your library.",
    confirmLabel: "Delete",
    destructive: true,
  },
  play: async ({ args, userEvent }) => {
    const dialog = await screen.findByRole("alertdialog", { name: "Delete config.json?" });
    await expect(dialog).toHaveTextContent("This cannot be undone.");
    await expect(dialog).toHaveAttribute("data-destructive");
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await expect(args.onConfirm).toHaveBeenCalledOnce();
  },
});

export const Closed = meta.story({
  args: { open: false },
  play: async () => {
    await expect(screen.queryByRole("alertdialog")).toBeNull();
  },
});

function WithTrigger(props: ConfirmDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <ConfirmDialog
        {...props}
        open={open}
        onCancel={() => {
          setOpen(false);
          props.onCancel();
        }}
        onConfirm={() => {
          setOpen(false);
          props.onConfirm();
        }}
      />
    </>
  );
}

export const FocusMovesInAndReturns = meta.story({
  render: (args) => <WithTrigger {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Open dialog" });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard("{Escape}");
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  },
});
