import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WorkspaceEmpty } from "./workspace-empty";

const meta = preview.meta({
  component: WorkspaceEmpty,
  args: { onNewTab: fn(), onOpenFile: fn() },
});

export const NoTabs = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
    await expect(args.onNewTab).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Open file…" }));
    await expect(args.onOpenFile).toHaveBeenCalled();
  },
});
