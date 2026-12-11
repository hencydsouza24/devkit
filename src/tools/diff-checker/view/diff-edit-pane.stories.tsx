import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DiffEditPane } from "./diff-edit-pane";

const meta = preview.meta({
  component: DiffEditPane,
  args: { label: "Original", text: "", onChange: fn(), onOpenFile: fn(), onClear: fn() },
});

export const Empty = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("button", { name: "Clear" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Open file…" }));
    await expect(args.onOpenFile).toHaveBeenCalled();
  },
});

export const Filled = meta.story({
  args: { text: "one\ntwo" },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(args.onClear).toHaveBeenCalled();
  },
});
