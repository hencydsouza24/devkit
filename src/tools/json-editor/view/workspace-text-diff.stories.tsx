import { expect, fn, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Harness } from "./workspace-story-harness";
import { LEFT, RIGHT, getRuntime, resetHarness } from "./workspace-story-support";
import { THREE_CHANGES, documentTexts, enterBoth, showTextView } from "./workspace-text-story-support";

const meta = preview.meta({
  component: Harness,
  decorators: [
    (Story) => (
      <div className="flex h-[40rem] w-[72rem] flex-col">
        <Story />
      </div>
    ),
  ],
  beforeEach: resetHarness,
});

export const TextViewDiffsBothPanelsEvenForInvalidJson = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a": 1', '{"a": 2');
    await expect(await canvas.findByText(/^Compare unavailable:/)).toBeVisible();
    const view = await showTextView(canvas, userEvent);
    await expect(view).toBeVisible();
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    await expect(canvas.queryByText(/^Compare unavailable:/)).not.toBeInTheDocument();
    // The diff replaces the two editors.
    await expect(canvas.queryByRole("textbox", { name: LEFT })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("textbox", { name: RIGHT })).not.toBeInTheDocument();
    await expect(view).toHaveTextContent(/\{"a": 1/);
    await expect(view).toHaveTextContent(/\{"a": 2/);
    await expect(getRuntime()?.compareOptions.getState().options.view).toBe("text");
  },
});

export const CompareAsTextInsteadWhenDataIsUnavailable = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a":1}', "[1,");
    await expect(await canvas.findByText(/^Compare unavailable: Right side is not valid JSON/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Compare as text instead" }));
    await expect(await canvas.findByRole("region", { name: "Text differences" })).toBeVisible();
    await expect(
      within(canvas.getByRole("radiogroup", { name: "Compare view" })).getByRole("radio", { name: "Text" }),
    ).toBeChecked();
    await expect(canvas.queryByRole("button", { name: "Compare as text instead" })).not.toBeInTheDocument();
    // Back to Data returns the two editors.
    await userEvent.click(
      within(canvas.getByRole("radiogroup", { name: "Compare view" })).getByRole("radio", { name: "Data" }),
    );
    await expect(await canvas.findByRole("textbox", { name: LEFT })).toBeVisible();
  },
});

export const IgnoreWhitespaceRemovesAnIndentationOnlyDifference = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{\n"a": 1\n}', '{\n    "a": 1\n}');
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    await userEvent.click(canvas.getByRole("switch", { name: "Ignore whitespace" }));
    await expect(await canvas.findByText("No differences")).toBeVisible();
    await userEvent.click(canvas.getByRole("switch", { name: "Ignore whitespace" }));
    await expect(await canvas.findByText("1 changed")).toBeVisible();
  },
});

export const MergingOneHunkWritesTheDocumentAndShrinksTheDiff = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 changed")).toBeVisible();
    const toRight = await canvas.findAllByRole("button", { name: "Copy change to right" });
    await userEvent.click(toRight[0]!);
    await waitFor(() => expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng"));
    await expect(documentTexts().left).toBe(THREE_CHANGES.left);
    await expect(await canvas.findByText("2 changed")).toBeVisible();

    const toLeft = await canvas.findAllByRole("button", { name: "Copy change to left" });
    await userEvent.click(toLeft[0]!);
    await waitFor(() => expect(documentTexts().left).toBe("a\nb\nc\nD\ne\nf\ng"));
    await expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng");
    await expect(await canvas.findByText("1 changed")).toBeVisible();
  },
});

export const CopyPatchWritesAUnifiedPatch = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, "one\ntwo\nthree", "one\n2\nthree");
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    const writeText = fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(canvas.getByRole("button", { name: "Copy patch" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const patch = String(writeText.mock.calls[0]?.[0]);
    await expect(patch).toMatch(/^--- /);
    await expect(patch).toContain("@@ -1,3 +1,3 @@");
    await expect(patch).toContain("-two");
    await expect(patch).toContain("+2");
    await expect(await canvas.findByText("Patch copied to the clipboard")).toBeVisible();
  },
});

export const CopyPatchReportsAFailure = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, "one", "two");
    await showTextView(canvas, userEvent);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    await userEvent.click(await canvas.findByRole("button", { name: "Copy patch" }));
    await expect(await canvas.findByText("Could not copy the patch: denied")).toBeVisible();
  },
});

export const NextAndPreviousMoveTheActiveHunk = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 in total")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("1 of 3")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("2 of 3")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Previous difference" }));
    await userEvent.click(canvas.getByRole("button", { name: "Previous difference" }));
    await expect(await canvas.findByText("3 of 3")).toBeVisible();
  },
});

export const UnifiedLayoutIsRemembered = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, "one", "two");
    const view = await showTextView(canvas, userEvent);
    await userEvent.click(within(canvas.getByRole("radiogroup", { name: "Diff layout" })).getByRole("radio", { name: "Unified" }));
    await waitFor(() => expect(view.querySelector(".cm-deletedChunk")).toBeVisible());
    await expect(getRuntime()?.compareOptions.getState().options.layout).toBe("unified");
  },
});

export const TypingInTheTextViewWritesTheDocument = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, "same", "same");
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("No differences")).toBeVisible();
    await userEvent.click(canvas.getByRole("textbox", { name: "Right text" }));
    await userEvent.keyboard("x");
    await waitFor(() => expect(documentTexts().right).toContain("x"));
    await expect(await canvas.findByText("1 changed")).toBeVisible();
  },
});

export const TooLargeToDiffAsText = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("switch", { name: "Compare" }));
    const runtime = getRuntime();
    const { layout } = runtime!.tabsStore.getState();
    const tab = layout.tabs[0]!;
    await waitFor(() => expect(runtime!.tabsStore.getState().layout.tabs[0]?.right).not.toBeNull());
    const rightId = runtime!.tabsStore.getState().layout.tabs[0]!.right!.documentId;
    await runtime!.documentsStore.getState().setText(rightId, "x".repeat(5 * 1024 * 1024 + 1));
    await runtime!.documentsStore.getState().setText(tab.left.documentId, "y");
    await userEvent.click(
      within(await canvas.findByRole("radiogroup", { name: "Compare view" })).getByRole("radio", { name: "Text" }),
    );
    await expect(await canvas.findByText(/^Text compare unavailable: Right side: Over the 5 MB limit.*too large to diff as text$/)).toBeVisible();
    await expect(canvas.queryByRole("region", { name: "Text differences" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Copy patch" })).toBeDisabled();
  },
});
