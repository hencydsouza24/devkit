import { expect, fn, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { syncTheme, useThemeStore } from "@/lib/theme/theme";
import { SettingsPage } from "./settings-page";

const meta = preview.meta({
  component: SettingsPage,
  args: { onCheckForUpdates: fn() },
  beforeEach: () => {
    useThemeStore.setState({ theme: "dark", accent: "blue" });
    const stop = syncTheme();
    return () => {
      stop();
      delete document.documentElement.dataset.theme;
      delete document.documentElement.dataset.accent;
    };
  },
});

export const Default = meta.story({});

export const PickLightAndViolet = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "Light" }));
    await userEvent.click(canvas.getByRole("radio", { name: "Violet" }));
    // The change is applied inside a view transition, a frame later.
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));
    await waitFor(() => expect(document.documentElement.dataset.accent).toBe("violet"));
  },
});

export const CheckForUpdates = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Check for updates" }));
    await expect(args.onCheckForUpdates).toHaveBeenCalledOnce();
  },
});
