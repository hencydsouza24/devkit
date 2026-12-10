import { expect, fn } from "storybook/test";
import preview from "../../../.storybook/preview";
import { InlineRename } from "./inline-rename";

const meta = preview.meta({
  component: InlineRename,
  args: {
    value: "config.json",
    ariaLabel: "Rename document",
    onCommit: fn(),
    onCancel: fn(),
  },
});

export const Editing = meta.story({
  play: async ({ canvas }) => {
    const input = canvas.getByRole("textbox", { name: "Rename document" });
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue("config.json");
    await expect(input).not.toHaveAttribute("aria-invalid");
  },
});

export const CommitsTrimmedNameOnEnter = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: "Rename document" });
    await userEvent.clear(input);
    await userEvent.type(input, "  settings.json {Enter}");
    await expect(args.onCommit).toHaveBeenCalledOnce();
    await expect(args.onCommit).toHaveBeenCalledWith("settings.json");
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
});

export const CancelsOnEscape = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: "Rename document" });
    await userEvent.type(input, "x{Escape}");
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await expect(args.onCommit).not.toHaveBeenCalled();
  },
});

export const RejectsEmptyName = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: "Rename document" });
    await userEvent.clear(input);
    await userEvent.keyboard("{Enter}");
    await expect(args.onCommit).not.toHaveBeenCalled();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveFocus();
  },
});

export const UnchangedNameCancels = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.keyboard("{Enter}");
    await expect(args.onCommit).not.toHaveBeenCalled();
    await expect(args.onCancel).toHaveBeenCalledOnce();
  },
});
