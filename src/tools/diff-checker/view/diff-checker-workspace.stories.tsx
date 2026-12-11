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
      viewMode: "edit",
      options: DEFAULT_DIFF_OPTIONS,
      undoStack: [],
    });
  },
});

export const EditAndCompare = meta.story({
  play: async ({ canvas, userEvent }) => {
    const left = canvas.getByRole("textbox", { name: "Original text" });
    const right = canvas.getByRole("textbox", { name: "Modified text" });

    await userEvent.click(left);
    await userEvent.paste("hello\nworld");
    await userEvent.click(right);
    await userEvent.paste("hello\ndevkit");

    await userEvent.click(canvas.getByRole("button", { name: "Find difference" }));
    await expect(await canvas.findByRole("region", { name: "Text differences" })).toBeVisible();
    await expect(canvas.getByText("1 change")).toBeVisible();
  },
});

export const SwapAndClear = meta.story({
  beforeEach: () => {
    useDiffCheckerStore.setState({
      leftText: "alpha",
      rightText: "beta",
      leftLabel: "a.txt",
      rightLabel: "b.txt",
      viewMode: "edit",
      options: DEFAULT_DIFF_OPTIONS,
      undoStack: [],
    });
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Swap sides" }));
    await expect(canvas.getByRole("textbox", { name: "b.txt text" })).toHaveValue("beta");
    await expect(canvas.getByRole("textbox", { name: "a.txt text" })).toHaveValue("alpha");

    await userEvent.click(canvas.getByRole("button", { name: "Clear all" }));
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toHaveValue("");
    await expect(canvas.getByRole("textbox", { name: "Modified text" })).toHaveValue("");
  },
});
