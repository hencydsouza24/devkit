import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { LabeledSwitch } from "./labeled-switch";

const meta = preview.meta({
  component: LabeledSwitch,
  args: { label: "Wrap", ariaLabel: "Wrap lines", checked: false, onChange: fn() },
});

export const Off = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("switch", { name: "Wrap lines" }));
    await expect(args.onChange).toHaveBeenCalled();
  },
});

export const On = meta.story({ args: { checked: true } });

export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("switch", { name: "Wrap lines" })).toHaveAttribute("aria-disabled", "true");
  },
});
