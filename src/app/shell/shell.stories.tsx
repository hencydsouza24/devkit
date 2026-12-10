import { lazy } from "react";
import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import type { Tool } from "../tool-registry";
import { Shell } from "./shell";
import { useShellStore } from "./shell-store";
import { useStatusStore } from "./status-store";

const Hash = () => <p className="p-7">Hash workspace</p>;
const Lazy = lazy(() => import("@/tools/json-editor"));

const tools: Tool[] = [
  { id: "json-editor", name: "JSON Editor", category: "format", component: Lazy },
  { id: "sha", name: "SHA / MD5", category: "hash", component: Hash },
];

const meta = preview.meta({
  component: Shell,
  decorators: [
    (Story) => (
      <div className="flex h-[36rem] flex-col">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    useShellStore.setState({ activeId: null });
    useStatusStore.setState({
      items: [{ id: "valid", label: "Valid JSON", status: "valid" }],
    });
  },
  args: { tools },
});

export const FirstToolOpen = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "JSON editor" })).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 1, name: "JSON Editor" })).toBeVisible();
    await expect(canvas.getByText("Valid JSON")).toBeVisible();
  },
});

export const SwitchTool = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "SHA / MD5" }));
    await expect(canvas.getByRole("heading", { level: 1, name: "SHA / MD5" })).toBeVisible();
    await expect(canvas.getByText("Hash workspace")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "SHA / MD5" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  },
});
