import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { createMemoryCompareRepository } from "@/lib/storage/compares";
import { createTab, useCompareStore, type CompareTab } from "@/tools/compare/store/compare-store";
import { CompareWorkspace } from "./compare-workspace";

function show(patch: Partial<CompareTab> = {}) {
  const tab = createTab("Compare 1", patch);
  useCompareStore.setState({ tabs: [tab], activeId: tab.id });
}

const meta = preview.meta({
  component: CompareWorkspace,
  args: { repository: createMemoryCompareRepository(), delayMs: 20 },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <div className="flex h-[40rem] w-[72rem] flex-col">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
  beforeEach: () => show(),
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

export const SwapRenameAndClear = meta.story({
  beforeEach: () => show({ leftText: "alpha", rightText: "beta", leftLabel: "a.txt", rightLabel: "b.txt" }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Swap sides" }));
    await expect(canvas.getByRole("textbox", { name: "b.txt text" })).toHaveTextContent("beta");

    await userEvent.click(canvas.getByRole("button", { name: "Rename b.txt" }));
    await userEvent.keyboard("before{Enter}");
    await expect(await canvas.findByRole("textbox", { name: "before text" })).toHaveTextContent("beta");

    await userEvent.click(canvas.getByRole("button", { name: "Clear all" }));
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toHaveTextContent(/^Paste or type/);
  },
});

export const SaveReopenAndRename = meta.story({
  args: { repository: createMemoryCompareRepository() },
  beforeEach: () => show({ leftText: "one", rightText: "two" }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled());

    await userEvent.dblClick(canvas.getByRole("tab", { name: "Compare 1" }));
    await userEvent.keyboard("Release notes{Enter}");
    await userEvent.click(canvas.getByRole("button", { name: "Saved" }));
    await expect(await canvas.findByRole("button", { name: "Open Release notes" })).toBeVisible();

    await userEvent.click(canvas.getByRole("tab", { name: "Release notes" }));
    await userEvent.keyboard("{Delete}");
    await userEvent.click(canvas.getByRole("button", { name: "Open Release notes" }));
    await expect(await canvas.findByRole("tab", { name: "Release notes" })).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Modified text" })).toHaveTextContent("two");
  },
});

export const AsksBeforeClosingUnsavedWork = meta.story({
  beforeEach: () => show({ leftText: "draft" }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: /Compare 1/ }));
    await userEvent.keyboard("{Delete}");
    await expect(await screen.findByRole("alertdialog")).toHaveTextContent("without saving");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toHaveTextContent("draft");
  },
});

export const JsonIgnoresKeyOrderAndFormatting = meta.story({
  beforeEach: () =>
    show({ leftText: '{"b":2,"a":1}', rightText: '{\n  "a": 1,\n  "b": 2\n}', view: "json" }),
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText("No differences")).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Text" }));
    await expect(await canvas.findByText("3 added")).toBeVisible();
  },
});

export const JsonDifference = meta.story({
  beforeEach: () => show({ leftText: '{"name":"devkit","v":1}', rightText: '{"v":2,"name":"devkit"}', view: "json" }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Copy change to right" })).toBeNull();
  },
});

export const InvalidJson = meta.story({
  beforeEach: () => show({ leftText: '{"a":', rightText: "{}", view: "json" }),
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Original is not valid JSON (line 1");
    await userEvent.click(canvas.getByRole("button", { name: "Fix in Text view" }));
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toHaveTextContent('{"a":');
  },
});
