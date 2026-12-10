import { expect, fn, waitFor, within, type userEvent as UserEventApi } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Harness } from "./workspace-story-harness";
import { LEFT, RIGHT, getRuntime, resetHarness } from "./workspace-story-support";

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

type Canvas = ReturnType<typeof within>;
type UserEvent = Pick<typeof UserEventApi, "click" | "paste">;

async function enterBoth(canvas: Canvas, userEvent: UserEvent, left: string, right: string) {
  await userEvent.click(await canvas.findByRole("switch", { name: "Compare" }));
  await userEvent.click(await canvas.findByRole("textbox", { name: RIGHT }));
  await userEvent.paste(right);
  await userEvent.click(canvas.getByRole("textbox", { name: LEFT }));
  await userEvent.paste(left);
}

async function showTextView(canvas: Canvas, userEvent: UserEvent) {
  const views = await canvas.findByRole("radiogroup", { name: "Compare view" });
  await userEvent.click(within(views).getByRole("radio", { name: "Text" }));
  return canvas.findByRole("region", { name: "Text differences" });
}

function documentTexts(): { left: string; right: string } {
  const runtime = getRuntime();
  if (!runtime) throw new Error("no runtime");
  const { layout } = runtime.tabsStore.getState();
  const tab = layout.tabs.find((item) => item.id === layout.activeTabId);
  const { documents } = runtime.documentsStore.getState();
  return {
    left: documents[tab?.left.documentId ?? ""]?.text ?? "",
    right: documents[tab?.right?.documentId ?? ""]?.text ?? "",
  };
}

const THREE_CHANGES = {
  left: "a\nb\nc\nd\ne\nf\ng",
  right: "a\nB\nc\nD\ne\nF\ng",
};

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
    await expect(view).toHaveTextContent(/-\s*\{"a": 1/);
    await expect(view).toHaveTextContent(/\+\s*\{"a": 2/);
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

export const MergeIsDisabledWhileTheDiffIsOutOfDate = meta.story({
  args: { compareDelayMs: 1500 },
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 changed")).toBeVisible();
    const runtime = getRuntime();
    const { layout } = runtime!.tabsStore.getState();
    const rightId = layout.tabs[0]!.right!.documentId;
    // A change from outside the diff (as a reload from disk would be): the diff has not caught up.
    await runtime!.documentsStore.getState().setText(rightId, "a\nb\nc\nd\ne\nf\ng\nextra");
    await expect(await canvas.findByText("Comparing…")).toBeVisible();
    const [arrow] = canvas.getAllByRole("button", { name: "Copy change to right" });
    await expect(arrow).toHaveAttribute("aria-disabled", "true");
    await expect(arrow).toHaveAccessibleDescription(/Comparing/);
    await userEvent.click(arrow!);
    await expect(documentTexts().right).toBe("a\nb\nc\nd\ne\nf\ng\nextra");
    await expect(documentTexts().left).toBe(THREE_CHANGES.left);

    await waitFor(() => expect(canvas.queryByText("Comparing…")).not.toBeInTheDocument(), { timeout: 4000 });
    const [enabled] = canvas.getAllByRole("button", { name: "Copy change to right" });
    await expect(enabled).not.toHaveAttribute("aria-disabled");
    await expect(await canvas.findByText("1 added")).toBeVisible();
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
    const view = await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 in total")).toBeVisible();
    const current = () => within(view).queryAllByRole("listitem").filter((row) => row.getAttribute("aria-current") === "true");

    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("1 of 3")).toBeVisible();
    await expect(current()).toHaveLength(1);
    await expect(current()[0]).toHaveTextContent(/-\s*b.*\+\s*B/s);

    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("2 of 3")).toBeVisible();
    await expect(current()[0]).toHaveTextContent(/-\s*d.*\+\s*D/s);

    await userEvent.click(canvas.getByRole("button", { name: "Previous difference" }));
    await expect(await canvas.findByText("1 of 3")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Previous difference" }));
    await expect(await canvas.findByText("3 of 3")).toBeVisible();
    await expect(current()[0]).toHaveTextContent(/-\s*f.*\+\s*F/s);
  },
});

export const UnifiedLayoutAndHiddenUnchangedLines = meta.story({
  play: async ({ canvas, userEvent }) => {
    const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`);
    await enterBoth(canvas, userEvent, lines.join("\n"), lines.map((l, i) => (i === 15 ? "changed" : l)).join("\n"));
    const view = await showTextView(canvas, userEvent);
    await userEvent.click(within(canvas.getByRole("radiogroup", { name: "Diff layout" })).getByRole("radio", { name: "Unified" }));
    // One column: the removed line, then the line that replaces it.
    await waitFor(() => expect(view).toHaveTextContent(/16\s*-\s*line 15\s*16\s*\+\s*changed/));
    await expect(getRuntime()?.compareOptions.getState().options.layout).toBe("unified");

    await userEvent.click(canvas.getByRole("switch", { name: "Hide unchanged lines" }));
    const folded = await within(view).findAllByRole("button", { name: /unchanged lines$/ });
    await expect(folded).toHaveLength(2);
    await expect(folded[0]).toHaveTextContent("12 unchanged lines");
    await userEvent.click(folded[0]!);
    await expect(within(view).getAllByRole("button", { name: /unchanged lines$/ })).toHaveLength(1);
    await expect(within(view).getByText("line 0")).toBeVisible();
  },
});

export const WrapIsDisabledForALargeDiff = meta.story({
  play: async ({ canvas, userEvent }) => {
    const many = Array.from({ length: 5_100 }, (_, i) => `row ${i}`).join("\n");
    await enterBoth(canvas, userEvent, many, `${many}\nlast`);
    await showTextView(canvas, userEvent);
    const wrap = await canvas.findByRole("switch", { name: "Wrap lines" });
    await waitFor(() => expect(wrap).toHaveAttribute("aria-disabled", "true"));
    await expect(canvas.getByText("Wrap needs 5,000 rows or fewer")).toBeVisible();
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
