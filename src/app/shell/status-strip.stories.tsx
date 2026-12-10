import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { StatusStrip } from "./status-strip";

const meta = preview.meta({
  component: StatusStrip,
  decorators: [
    (Story) => (
      <div className="w-[48rem]">
        <Story />
      </div>
    ),
  ],
});

export const WithItems = meta.story({
  args: {
    items: [
      { id: "valid", label: "Valid JSON", status: "valid" },
      { id: "depth", label: "2 levels deep" },
      { id: "time", label: "0.4 ms" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Valid JSON")).toBeVisible();
    await expect(canvas.getByText("2 levels deep")).toBeVisible();
    await expect(canvas.getByText("0.4 ms")).toBeVisible();
    await expect(canvas.getByText("Local only · works offline")).toBeVisible();
  },
});

export const ErrorItem = meta.story({
  args: {
    items: [{ id: "valid", label: "Unexpected token at line 3", status: "error" }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Unexpected token at line 3")).toBeVisible();
  },
});

export const NoItems = meta.story({
  args: { items: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Local only · works offline")).toBeVisible();
  },
});
