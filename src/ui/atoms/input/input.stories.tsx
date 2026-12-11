import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Input } from "./input";

const meta = preview.meta({
  component: Input,
  args: { placeholder: "Search tools", "aria-label": "Search tools" },
});

export const Default = meta.story({
  args: { onChange: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "json");
    await expect(args.onChange).toHaveBeenCalled();
    await expect(canvas.getByRole("textbox")).toHaveValue("json");
  },
});

export const Invalid = meta.story({
  args: { invalid: true, defaultValue: "{ broken" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toBeInvalid();
  },
});

export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toBeDisabled();
  },
});
