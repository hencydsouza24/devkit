import { useState } from "react";
import { expect, fireEvent, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { InlineRename, type InlineRenameProps } from "./inline-rename";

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

function RerenderingParent(props: InlineRenameProps) {
  const [renders, setRenders] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setRenders(renders + 1)}>
        Re-render {renders}
      </button>
      <InlineRename {...props} ariaLabel={`${props.ariaLabel} ${renders}`} onCancel={() => {}} />
    </>
  );
}

export const KeepsTypedTextWhenTheParentRerenders = meta.story({
  render: (args) => <RerenderingParent {...args} />,
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await expect(input).toHaveFocus();
    await userEvent.keyboard("draft");
    await expect(input).toHaveValue("draft");
    // fireEvent does not move focus, so the input is not blurred.
    await fireEvent.click(canvas.getByRole("button", { name: /Re-render/ }));
    await expect(canvas.getByRole("textbox", { name: "Rename document 1" })).toBe(input);
    await userEvent.keyboard("!");
    await expect(input).toHaveValue("draft!");
  },
});

export const KeepsTypedTextAfterAnInvalidAttempt = meta.story({
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: "Rename document" });
    await userEvent.clear(input);
    await userEvent.keyboard("{Enter}");
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await userEvent.keyboard("ab");
    await expect(input).toHaveValue("ab");
    await expect(input).not.toHaveAttribute("aria-invalid");
  },
});
