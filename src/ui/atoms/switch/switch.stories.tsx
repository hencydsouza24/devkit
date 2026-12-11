import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Switch } from "./switch";

const meta = preview.meta({
  component: Switch,
  args: { "aria-label": "Sort keys" },
});

export const Off = meta.story({
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole("switch", { name: "Sort keys" });
    await expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
  },
});

export const On = meta.story({
  args: { defaultChecked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("switch")).toBeChecked();
  },
});

export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
  },
});
