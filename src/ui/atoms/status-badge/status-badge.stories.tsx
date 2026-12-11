import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { StatusBadge } from "./status-badge";

const meta = preview.meta({ component: StatusBadge });

export const Valid = meta.story({
  args: { status: "valid", label: "Valid JSON" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Valid JSON")).toBeVisible();
  },
});

export const Pending = meta.story({ args: { status: "pending" } });

export const ErrorState = meta.story({
  name: "Error",
  args: { status: "error", label: "Unexpected token at line 3" },
});
