import { expect, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Harness } from "./workspace-story-harness";
import { getRuntime, resetHarness } from "./workspace-story-support";
import {
  THREE_CHANGES,
  documentTexts,
  enterBoth,
  showTextView,
  type Canvas,
} from "./workspace-text-story-support";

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

function rightDocumentId(): string {
  const id = getRuntime()?.tabsStore.getState().layout.tabs[0]?.right?.documentId;
  if (!id) throw new Error("no right document");
  return id;
}

/** Merging is off while the diff catches up; wait for the arrows, then take the nth one. */
async function arrow(canvas: Canvas, name: string, index: number): Promise<HTMLElement> {
  await waitFor(() => {
    for (const button of canvas.getAllByRole("button", { name })) expect(button).not.toHaveAttribute("aria-disabled");
  });
  return canvas.getAllByRole("button", { name })[index]!;
}

export const MergeThenUndoRestoresTheExactOriginalText = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 changed")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument();

    await userEvent.click(await arrow(canvas, "Copy change to right", 0));
    await waitFor(() => expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng"));
    await expect(await canvas.findByText("Merged a change into the right text")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Undo merge: restore right text" }));
    await waitFor(() => expect(documentTexts().right).toBe(THREE_CHANGES.right));
    await expect(documentTexts().left).toBe(THREE_CHANGES.left);
    await waitFor(() => expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument());
    await expect(await canvas.findByText("3 changed")).toBeVisible();
  },
});

export const UndoIsRefusedAfterALaterEdit = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 changed")).toBeVisible();
    await userEvent.click(await arrow(canvas, "Copy change to right", 0));
    await waitFor(() => expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng"));

    await getRuntime()!.documentsStore.getState().setText(rightDocumentId(), "edited after the merge");
    await userEvent.click(await canvas.findByRole("button", { name: "Undo merge: restore right text" }));
    await expect(await canvas.findByText("The text changed after the merge; nothing was restored")).toBeVisible();
    await expect(documentTexts().right).toBe("edited after the merge");
    await expect(documentTexts().left).toBe(THREE_CHANGES.left);
    // The refused entry is dropped: there is nothing left to undo.
    await expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument();
  },
});

export const TwoMergesThenTwoUndosRunNewestFirst = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
    await showTextView(canvas, userEvent);
    await expect(await canvas.findByText("3 changed")).toBeVisible();

    await userEvent.click(await arrow(canvas, "Copy change to right", 0));
    await waitFor(() => expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng"));
    await expect(await canvas.findByText("2 changed")).toBeVisible();
    await userEvent.click(await arrow(canvas, "Copy change to left", 0));
    await waitFor(() => expect(documentTexts().left).toBe("a\nb\nc\nD\ne\nf\ng"));
    await expect(await canvas.findByText("Merged a change into the left text (2 merges can be undone)")).toBeVisible();

    // The newest merge first: it wrote the left text.
    await userEvent.click(canvas.getByRole("button", { name: "Undo merge: restore left text" }));
    await waitFor(() => expect(documentTexts().left).toBe(THREE_CHANGES.left));
    await expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng");
    await userEvent.click(await canvas.findByRole("button", { name: "Undo merge: restore right text" }));
    await waitFor(() => expect(documentTexts().right).toBe(THREE_CHANGES.right));
    await expect(documentTexts().left).toBe(THREE_CHANGES.left);
    await waitFor(() => expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument());
  },
});

export const AFailingSaveIsReportedNotThrown = meta.story({
  play: async ({ canvas, userEvent }) => {
    const unhandled: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      unhandled.push(event.reason);
    };
    window.addEventListener("unhandledrejection", onRejection);
    try {
      await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
      await showTextView(canvas, userEvent);
      await expect(await canvas.findByText("3 changed")).toBeVisible();
      getRuntime()!.documentsStore.setState({
        setText: () => Promise.reject(new Error("disk full")),
      });

      await userEvent.click(await arrow(canvas, "Copy change to right", 0));
      const alert = await canvas.findByRole("alert");
      await expect(alert).toHaveTextContent("Merge failed: disk full. The right text may have changed: check it.");
      await expect(documentTexts().right).toBe(THREE_CHANGES.right);
      await expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 100));
      await expect(unhandled).toEqual([]);
    } finally {
      window.removeEventListener("unhandledrejection", onRejection);
    }
  },
});

async function mergeOnce(canvas: Canvas, userEvent: Parameters<typeof enterBoth>[1]) {
  await enterBoth(canvas, userEvent, THREE_CHANGES.left, THREE_CHANGES.right);
  await showTextView(canvas, userEvent);
  await expect(await canvas.findByText("3 changed")).toBeVisible();
  await userEvent.click(await arrow(canvas, "Copy change to right", 0));
  await waitFor(() => expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng"));
  await expect(await canvas.findByRole("button", { name: "Undo merge: restore right text" })).toBeVisible();
}

export const UndoSurvivesSwitchingToAnotherTabAndBack = meta.story({
  play: async ({ canvas, userEvent }) => {
    await mergeOnce(canvas, userEvent);
    const runtime = getRuntime()!;
    const firstTab = runtime.tabsStore.getState().layout.tabs[0]!.id;

    await runtime.ops.newTab();
    await waitFor(() => expect(canvas.queryByRole("region", { name: "Text differences" })).not.toBeInTheDocument());
    await expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument();
    runtime.tabsStore.getState().activateTab(firstTab);

    await userEvent.click(await canvas.findByRole("button", { name: "Undo merge: restore right text" }));
    await waitFor(() => expect(documentTexts().right).toBe(THREE_CHANGES.right));
    await expect(documentTexts().left).toBe(THREE_CHANGES.left);
  },
});

export const UndoSurvivesFlippingToDataAndBack = meta.story({
  play: async ({ canvas, userEvent }) => {
    await mergeOnce(canvas, userEvent);
    const views = canvas.getByRole("radiogroup", { name: "Compare view" });
    await userEvent.click(within(views).getByRole("radio", { name: "Data" }));
    await waitFor(() => expect(canvas.queryByRole("region", { name: "Text differences" })).not.toBeInTheDocument());
    await showTextView(canvas, userEvent);

    await userEvent.click(await canvas.findByRole("button", { name: "Undo merge: restore right text" }));
    await waitFor(() => expect(documentTexts().right).toBe(THREE_CHANGES.right));
  },
});

export const TurningCompareOffClearsTheUndo = meta.story({
  play: async ({ canvas, userEvent }) => {
    await mergeOnce(canvas, userEvent);
    await userEvent.click(canvas.getByRole("switch", { name: "Compare" }));
    await waitFor(() => expect(canvas.queryByRole("radiogroup", { name: "Compare view" })).not.toBeInTheDocument());
    await userEvent.click(canvas.getByRole("switch", { name: "Compare" }));
    await showTextView(canvas, userEvent);
    await expect(canvas.queryByRole("button", { name: /^Undo merge/ })).not.toBeInTheDocument();
    await expect(documentTexts().right).toBe("a\nb\nc\nD\ne\nF\ng");
  },
});
