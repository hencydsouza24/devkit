import { expect, waitFor, within, type userEvent as UserEventApi } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Harness } from "./workspace-story-harness";
import { LEFT, RIGHT, resetHarness } from "./workspace-story-support";

const decorators = [
  (Story: () => React.ReactElement) => (
    <div className="flex h-[40rem] w-[72rem] flex-col">
      <Story />
    </div>
  ),
];

const meta = preview.meta({
  component: Harness,
  decorators,
  beforeEach: resetHarness,
});

const mode = (editor: HTMLElement) => editor.getAttribute("data-mode");

type Canvas = ReturnType<typeof within>;
type UserEvent = Pick<typeof UserEventApi, "click" | "paste">;

async function enterBoth(canvas: Canvas, userEvent: UserEvent, left: string, right: string) {
  await userEvent.click(await canvas.findByRole("switch", { name: "Compare" }));
  await userEvent.click(await canvas.findByRole("textbox", { name: RIGHT }));
  await userEvent.paste(right);
  await userEvent.click(canvas.getByRole("textbox", { name: LEFT }));
  await userEvent.paste(left);
}

export const CompareRevealsTheRightPanelInTreeMode = meta.story({
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole("textbox", { name: RIGHT })).not.toBeInTheDocument();
    const toggle = await canvas.findByRole("switch", { name: "Compare" });
    await expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    const right = await canvas.findByRole("textbox", { name: RIGHT });
    await waitFor(() => expect(mode(right)).toBe("tree"));
    await expect(mode(canvas.getByRole("textbox", { name: LEFT }))).toBe("tree");
    await expect(canvas.getByRole("switch", { name: "Compare" })).toBeChecked();
    await expect(canvas.getByRole("switch", { name: "Split view" })).toBeChecked();
    await expect(right).not.toHaveAttribute("readonly");
    await expect(canvas.getByRole("textbox", { name: LEFT })).not.toHaveAttribute("readonly");
  },
});

export const SummaryAndHighlightsFollowTheText = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a":1,"b":2}', '{"a":2,"c":3}');
    await expect(await canvas.findByText("1 added")).toBeVisible();
    await expect(canvas.getByText("1 removed")).toBeVisible();
    await expect(canvas.getByText("1 changed")).toBeVisible();
    const leftMarks = canvas.getByRole("list", { name: `${LEFT} highlights` });
    const rightMarks = canvas.getByRole("list", { name: `${RIGHT} highlights` });
    await waitFor(() => expect(leftMarks).toHaveTextContent("diff-removed: b"));
    await expect(leftMarks).toHaveTextContent("diff-changed: a");
    await expect(rightMarks).toHaveTextContent("diff-added: c");
    await expect(rightMarks).toHaveTextContent("diff-changed: a");

    // Making the sides equal changes the decoration key: the highlights are re-applied, now empty.
    const right = canvas.getByRole("textbox", { name: RIGHT });
    await userEvent.clear(right);
    await userEvent.click(right);
    await userEvent.paste('{"b":2,"a":1}');
    await expect(await canvas.findByText("No differences")).toBeVisible();
    await waitFor(() => expect(rightMarks).toBeEmptyDOMElement());
    await expect(leftMarks).toBeEmptyDOMElement();
  },
});

export const NextSwitchesATextPanelToTreeAndScrolls = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a":1,"b":2}', '{"a":2,"c":3}');
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    const left = canvas.getByRole("textbox", { name: LEFT });
    await userEvent.click(
      within(canvas.getByRole("radiogroup", { name: "Left editor mode" })).getByRole("radio", { name: "Text" }),
    );
    await waitFor(() => expect(mode(left)).toBe("text"));

    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await waitFor(() => expect(mode(left)).toBe("tree"));
    await expect(await canvas.findByText("1 of 3")).toBeVisible();
    await expect(await canvas.findAllByText("Scrolled to a")).toHaveLength(2);

    // Document order: a (changed, both panels), b (removed, left only), c (added, right only).
    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("2 of 3")).toBeVisible();
    await expect(await canvas.findByText("Scrolled to b")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("3 of 3")).toBeVisible();
    await expect(await canvas.findByText("Scrolled to c")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(await canvas.findByText("1 of 3")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Previous difference" }));
    await expect(await canvas.findByText("3 of 3")).toBeVisible();
  },
});

export const InvalidSideDisablesCompare = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a":1}', "[1,");
    await expect(
      await canvas.findByText(/^Compare unavailable: Right side is not valid JSON \(line 1, column \d+\)$/),
    ).toBeVisible();
    await expect(canvas.queryByText(/added/)).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Next difference" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("list", { name: `${LEFT} highlights` })).toBeEmptyDOMElement();
  },
});

export const TurningCompareOffKeepsBothPanels = meta.story({
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a":1}', '{"a":2}');
    await expect(await canvas.findByText("1 changed")).toBeVisible();
    await userEvent.click(canvas.getByRole("switch", { name: "Compare" }));
    await waitFor(() => expect(canvas.queryByRole("group", { name: "Differences" })).not.toBeInTheDocument());
    await expect(canvas.getByRole("textbox", { name: RIGHT })).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: LEFT })).toBeVisible();
    await expect(canvas.getByRole("switch", { name: "Split view" })).toBeChecked();
    await expect(canvas.getByRole("list", { name: `${LEFT} highlights` })).toBeEmptyDOMElement();
  },
});

export const QuickTreeSwitchAfterTypingNeverShowsStaleHighlights = meta.story({
  // A long debounce, so the quick switch is quick however slow the test runner is.
  args: { compareDelayMs: 2000 },
  play: async ({ canvas, userEvent }) => {
    await enterBoth(canvas, userEvent, '{"a":1,"b":2}', '{"a":2,"b":2}');
    const leftMarks = canvas.getByRole("list", { name: `${LEFT} highlights` });
    const rightMarks = canvas.getByRole("list", { name: `${RIGHT} highlights` });
    await waitFor(() => expect(rightMarks).toHaveTextContent("diff-changed: a"), { timeout: 5000 });

    // Type in the right panel as text, then go back to tree before the 300 ms debounce settles.
    await userEvent.click(
      within(canvas.getByRole("radiogroup", { name: "Right editor mode" })).getByRole("radio", { name: "Text" }),
    );
    const right = canvas.getByRole("textbox", { name: RIGHT });
    await userEvent.clear(right);
    await userEvent.paste('{"a":1,"b":3}');
    await userEvent.click(
      within(canvas.getByRole("radiogroup", { name: "Right editor mode" })).getByRole("radio", { name: "Tree" }),
    );

    // While the result is out of date nothing is highlighted: missing beats wrong.
    await expect(right).toHaveAttribute("data-mode", "tree");
    await expect(rightMarks).toBeEmptyDOMElement();
    await expect(leftMarks).toBeEmptyDOMElement();

    // Once it settles, both trees show the current result, on b rather than the old a.
    await waitFor(() => expect(rightMarks).toHaveTextContent("diff-changed: b"), { timeout: 5000 });
    await expect(rightMarks).not.toHaveTextContent("diff-changed: a");
    await expect(leftMarks).toHaveTextContent("diff-changed: b");
    await expect(leftMarks).not.toHaveTextContent("diff-changed: a");
  },
});
