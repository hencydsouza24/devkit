import { expect, fn } from "storybook/test";
import preview from "../../../.storybook/preview";
import type { Tool } from "../tool-registry";
import { Rail } from "./rail";

const Empty = () => null;

const tools: Tool[] = [
  { id: "json-editor", name: "JSON Editor", category: "format", component: Empty },
  { id: "base64", name: "Base64", category: "encode", component: Empty },
  { id: "sha", name: "SHA / MD5", category: "hash", component: Empty },
];

const meta = preview.meta({
  component: Rail,
  decorators: [
    (Story) => (
      <div className="flex h-[32rem]">
        <Story />
      </div>
    ),
  ],
  args: { tools, activeId: "json-editor", onSelect: fn() },
});

export const ActiveTool = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await expect(canvas.getByText("format")).toBeVisible();
    await expect(canvas.getByText("encode")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "JSON Editor" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(canvas.getByRole("button", { name: "Base64" })).not.toHaveAttribute(
      "aria-current",
    );
  },
});

export const SelectOther = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "SHA / MD5" }));
    await expect(args.onSelect).toHaveBeenCalledWith("sha");
  },
});

export const GroupedByCategory = meta.story({
  args: {
    tools: [
      ...tools,
      { id: "json-diff", name: "JSON Diff", category: "format", component: Empty },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("format")).toHaveLength(1);
    await expect(canvas.getAllByRole("button")).toHaveLength(4);
  },
});

export const Collapsed = meta.story({
  args: { collapsed: true, onToggleCollapse: fn() },
  play: async ({ canvas, userEvent, args }) => {
    const nav = canvas.getByRole("navigation", { name: "Tools" });
    await expect(nav).toHaveAttribute("data-collapsed", "true");
    await expect(canvas.queryByText("devkit")).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "JSON Editor" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Expand sidebar" }));
    await expect(args.onToggleCollapse).toHaveBeenCalledTimes(1);
  },
});
