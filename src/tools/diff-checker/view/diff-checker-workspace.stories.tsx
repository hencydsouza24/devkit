import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import {
  DEFAULT_DIFF_OPTIONS,
  useDiffCheckerStore,
} from "@/tools/diff-checker/store/diff-checker-store";
import { DiffCheckerWorkspace } from "./diff-checker-workspace";

const meta = preview.meta({
  component: DiffCheckerWorkspace,
  decorators: [
    (Story) => (
      <div className="flex h-[40rem] w-[72rem] flex-col">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    useDiffCheckerStore.setState({
      leftText: "",
      rightText: "",
      leftLabel: "Original",
      rightLabel: "Modified",
      options: DEFAULT_DIFF_OPTIONS,
    });
  },
});

export const ComparesWhileYouType = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Original text" }));
    await userEvent.paste("hello\nworld");
    await userEvent.click(canvas.getByRole("textbox", { name: "Modified text" }));
    await userEvent.paste("hello\ndevkit");
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Copy change to right" }));
    await expect(await canvas.findByText("No differences")).toBeVisible();
  },
});

export const SwapAndClear = meta.story({
  beforeEach: () => {
    useDiffCheckerStore.setState({
      leftText: "alpha",
      rightText: "beta",
      leftLabel: "a.txt",
      rightLabel: "b.txt",
      options: DEFAULT_DIFF_OPTIONS,
    });
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Swap sides" }));
    await expect(canvas.getByRole("textbox", { name: "b.txt text" })).toHaveTextContent("beta");
    await expect(canvas.getByRole("textbox", { name: "a.txt text" })).toHaveTextContent("alpha");

    await userEvent.click(canvas.getByRole("button", { name: "Clear all" }));
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toHaveTextContent(/^Paste or type/);
    await expect(canvas.getByRole("textbox", { name: "Modified text" })).toHaveTextContent(/^Paste or type/);
  },
});
