import { lazy, useState } from "react";
import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import type { Tool } from "../tool-registry";
import { Shell } from "./shell";
import { useShellStore } from "./shell-store";
import { useStatusStore } from "./status-store";

const Format = () => <p className="p-7">Format workspace</p>;
const Hash = () => <p className="p-7">Hash workspace</p>;

const tools: Tool[] = [
  { id: "format", name: "Formatter", category: "format", component: Format },
  { id: "sha", name: "SHA / MD5", category: "hash", component: Hash },
];

// A fresh lazy component per call, so the Suspense fallback shows every time.
function makeSlowTools(): Tool[] {
  const Slow = lazy(
    () =>
      new Promise<{ default: typeof Format }>((resolve) => {
        setTimeout(() => resolve({ default: Format }), 300);
      }),
  );
  return [{ id: "format", name: "Formatter", category: "format", component: Slow }, tools[1]];
}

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
    useShellStore.setState({ activeId: null, railCollapsed: false });
    useStatusStore.setState({
      items: [{ id: "valid", label: "Valid JSON", status: "valid" }],
    });
  },
  args: { tools },
});

export const FirstToolOpen = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "Formatter" })).toBeVisible();
    await expect(canvas.getByText("Format workspace")).toBeVisible();
    await expect(canvas.getByText("Valid JSON")).toBeVisible();
  },
});

export const LoadingTool = meta.story({
  render: function Render(args) {
    const [slowTools] = useState(makeSlowTools);
    return <Shell {...args} tools={slowTools} />;
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Loading tool")).toBeVisible();
    await expect(await canvas.findByText("Format workspace")).toBeVisible();
    await expect(canvas.queryByText("Loading tool")).not.toBeInTheDocument();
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

export const CollapseAndExpandSidebar = meta.story({
  play: async ({ canvas, userEvent }) => {
    const nav = canvas.getByRole("navigation", { name: "Tools" });
    await expect(nav).toHaveAttribute("data-collapsed", "false");
    await userEvent.click(canvas.getByRole("button", { name: "Collapse sidebar" }));
    await expect(nav).toHaveAttribute("data-collapsed", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Expand sidebar" }));
    await expect(nav).toHaveAttribute("data-collapsed", "false");
  },
});

const Settings = () => <p className="p-7">Settings workspace</p>;

export const OpenSettings = meta.story({
  args: { settings: { id: "settings", name: "Settings", component: Settings } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Settings" }));
    await expect(canvas.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await expect(canvas.getByText("Settings workspace")).toBeVisible();
  },
});

export const WithBanner = meta.story({
  args: { banner: <p role="status" className="border-b border-rule bg-panel px-7 py-2.5 text-sm">devkit 0.7.0 is available.</p> },
  play: async ({ canvas }) => {
    const banner = canvas.getByText("devkit 0.7.0 is available.");
    const title = canvas.getByRole("heading", { level: 1, name: "Formatter" });
    await expect(banner).toBeVisible();
    // The banner sits above the page title, in the content column.
    await expect(banner.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
});
