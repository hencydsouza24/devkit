import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Textarea } from "./textarea";

const meta = preview.meta({
  component: Textarea,
  args: { "aria-label": "Original text", onChange: fn() },
});

export const Empty = meta.story({
  args: { placeholder: "Paste or open original text…" },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Original text" }), "a");
    await expect(args.onChange).toHaveBeenCalled();
  },
});

export const Filled = meta.story({ args: { defaultValue: "one\ntwo" } });

export const Disabled = meta.story({
  args: { disabled: true, defaultValue: "locked" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toBeDisabled();
  },
});
