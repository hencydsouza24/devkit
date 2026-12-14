import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Button } from "./button";

const meta = preview.meta({
  component: Button,
  args: { children: "Button" },
});

export const Primary = meta.story({
  args: { variant: "primary", onClick: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Button" }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
});

export const Secondary = meta.story({ args: { variant: "secondary" } });

export const Ghost = meta.story({ args: { variant: "ghost" } });

export const Destructive = meta.story({ args: { variant: "destructive", children: "Delete" } });

export const Small = meta.story({
  args: { variant: "secondary", size: "sm", children: "Rename" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Rename" })).toHaveClass("h-7");
  },
});

export const Pressed = meta.story({
  args: { variant: "secondary", "aria-pressed": true, children: "Saved" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Saved", pressed: true })).toHaveClass("aria-pressed:border-accent");
  },
});

export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeDisabled();
  },
});
