import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Button } from "@/ui/atoms/button/button";
import { Notice } from "./notice";

const meta = preview.meta({
  component: Notice,
  args: { status: "valid", message: "Patch copied to clipboard" },
});

export const Success = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Patch copied");
  },
});

export const ErrorState = meta.story({
  name: "Error",
  args: { status: "error", message: "Could not open file", onDismiss: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Could not open file");
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await expect(args.onDismiss).toHaveBeenCalled();
  },
});

export const WithActions = meta.story({
  args: { message: "Merged change", actions: <Button size="sm" variant="secondary">Undo merge</Button> },
});
