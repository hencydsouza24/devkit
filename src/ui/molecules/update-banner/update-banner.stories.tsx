import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { UpdateBanner } from "./update-banner";

const meta = preview.meta({
  component: UpdateBanner,
  parameters: { layout: "fullscreen" },
  args: {
    version: "0.2.0",
    onCheck: fn(),
    onInstall: fn(),
    onRestart: fn(),
    onDismiss: fn(),
  },
});

export const Available = meta.story({
  args: { state: "available" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Update now" }));
    await expect(args.onInstall).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Later" }));
    await expect(args.onDismiss).toHaveBeenCalledOnce();
  },
});

export const Downloading = meta.story({
  args: { state: "downloading", percent: 42 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("42%")).toBeVisible();
  },
});

export const DownloadingUnknownSize = meta.story({
  args: { state: "downloading", percent: null },
});

export const Ready = meta.story({
  args: { state: "ready" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Restart to finish" }));
    await expect(args.onRestart).toHaveBeenCalledOnce();
  },
});

export const ErrorState = meta.story({
  name: "Error",
  args: { state: "error", message: "Signature check failed" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onInstall).toHaveBeenCalledOnce();
  },
});

export const Checking = meta.story({
  args: { state: "checking" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Checking for updates")).toBeVisible();
  },
});

export const UpToDate = meta.story({
  args: { state: "current" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await expect(args.onDismiss).toHaveBeenCalledOnce();
  },
});

export const CheckFailed = meta.story({
  args: { state: "check-failed", message: "network is unreachable" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onCheck).toHaveBeenCalledOnce();
  },
});
