import { useState } from "react";
import { expect, fn, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { isMacPlatform } from "@/lib/shortcuts/shortcuts";
import { MergeView, type MergeViewProps } from "./merge-view";

const OPTIONS = {
  layout: "split",
  precision: "word",
  ignoreWhitespace: false,
  ignoreCase: false,
  hideUnchanged: false,
  wrap: false,
} as const;

/** Holds the two texts, as a screen would. */
function Controlled(props: MergeViewProps) {
  const [left, setLeft] = useState(props.left);
  const [right, setRight] = useState(props.right);
  return (
    <div className="flex h-96 w-[64rem] flex-col">
      <MergeView
        {...props}
        left={left}
        right={right}
        onLeftChange={(text) => {
          setLeft(text);
          props.onLeftChange(text);
        }}
        onRightChange={(text) => {
          setRight(text);
          props.onRightChange(text);
        }}
      />
    </div>
  );
}

const meta = preview.meta({
  component: MergeView,
  render: (args) => <Controlled {...args} />,
  args: {
    left: '{\n  "port": 3000,\n  "host": "localhost"\n}',
    right: '{\n  "port": 8080,\n  "host": "localhost"\n}',
    leftLabel: "Original",
    rightLabel: "Modified",
    options: OPTIONS,
    onLeftChange: fn(),
    onRightChange: fn(),
  },
});

const changed = (root: HTMLElement) => root.querySelectorAll(".cm-changedLine").length;

export const Split = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toBeVisible();
    await waitFor(() => expect(changed(canvasElement)).toBe(2));
  },
});

export const HighlightsFollowTyping = meta.story({
  args: { left: "same", right: "same" },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await expect(changed(canvasElement)).toBe(0);
    await userEvent.click(canvas.getByRole("textbox", { name: "Modified text" }));
    await userEvent.keyboard("x");
    await expect(args.onRightChange).toHaveBeenCalled();
    await waitFor(() => expect(changed(canvasElement)).toBe(2));
  },
});

export const CopyAChangeEitherWay = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    const toLeft = await canvas.findByRole("button", { name: "Copy change to left" });
    const toRight = canvas.getByRole("button", { name: "Copy change to right" });
    // Side by side, not stacked: a stacked pair leaves one unclickable by mouse.
    await expect(toLeft.getBoundingClientRect().right).toBeLessThanOrEqual(toRight.getBoundingClientRect().left);
    await userEvent.click(toRight);
    await expect(args.onRightChange).toHaveBeenLastCalledWith(args.left);
    await expect(args.onLeftChange).not.toHaveBeenCalled();
  },
});

export const CopyKeepsCrlf = meta.story({
  args: { left: "a\r\nb\r\nc", right: "a\r\nB\r\nc" },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Copy change to left" }));
    await expect(args.onLeftChange).toHaveBeenLastCalledWith("a\r\nB\r\nc");
  },
});

export const Unified = meta.story({
  args: { options: { ...OPTIONS, layout: "unified" } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Keep new" }));
    await expect(args.onLeftChange).toHaveBeenLastCalledWith(args.right);
  },
});

export const HideUnchanged = meta.story({
  args: {
    left: Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n"),
    right: Array.from({ length: 30 }, (_, i) => (i === 15 ? "changed" : `line ${i}`)).join("\n"),
    options: { ...OPTIONS, hideUnchanged: true },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(".cm-collapsedLines").length).toBeGreaterThan(0));
  },
});

const MOD = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
const UNDO = `{${MOD}>}z{/${MOD}}`;

export const UndoACopy = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Copy change to right" }));
    await userEvent.keyboard(UNDO);
    await expect(args.onRightChange).toHaveBeenLastCalledWith(args.right);
  },
});

export const UndoKeepNewInUnified = meta.story({
  args: { options: { ...OPTIONS, layout: "unified" } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Keep new" }));
    await userEvent.keyboard(UNDO);
    await expect(args.onLeftChange).toHaveBeenLastCalledWith(args.left);
    await expect(await canvas.findByRole("button", { name: "Keep new" })).toBeVisible();
  },
});

/** Rebuilds the editors, as switching tabs does. */
function Reopenable(props: MergeViewProps) {
  const [left, setLeft] = useState(props.left);
  const [right, setRight] = useState(props.right);
  const [times, setTimes] = useState(0);
  return (
    <div className="flex h-96 w-[64rem] flex-col">
      <button type="button" onClick={() => setTimes(times + 1)}>
        Reopen
      </button>
      <MergeView
        {...props}
        key={times}
        left={left}
        right={right}
        onLeftChange={setLeft}
        onRightChange={(text) => {
          setRight(text);
          props.onRightChange(text);
        }}
      />
    </div>
  );
}

export const UndoAfterReopening = meta.story({
  args: { historyKey: "story-reopen" },
  render: (args) => <Reopenable {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Copy change to right" }));
    await userEvent.click(canvas.getByRole("button", { name: "Reopen" }));
    await userEvent.click(canvas.getByRole("textbox", { name: "Modified text" }));
    await userEvent.keyboard(UNDO);
    await expect(args.onRightChange).toHaveBeenLastCalledWith(args.right);
  },
});

export const UnifiedKeepsUpWhileIgnoringWhitespace = meta.story({
  args: {
    left: "    a\n    b\nc",
    right: "a\nb\nc",
    options: { ...OPTIONS, layout: "unified", ignoreWhitespace: true },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const removed = () => canvasElement.querySelectorAll(".cm-deletedChunk").length;
    await expect(removed()).toBe(0);
    await userEvent.click(canvas.getByRole("textbox", { name: "Modified text" }));
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{End}x");
    // Only the edited line stays listed once the whole text has been diffed again.
    await waitFor(async () => {
      await expect(removed()).toBe(1);
      await expect(canvasElement.querySelector(".cm-deletedChunk")).toHaveTextContent(/restore old\s*c/i);
    });
  },
});

export const Empty = meta.story({ args: { left: "", right: "" } });

export const FindInAPane = meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Modified text" }));
    await userEvent.keyboard(isMacPlatform() ? "{Meta>}f{/Meta}" : "{Control>}f{/Control}");
    const find = await canvas.findByRole("textbox", { name: "Find" });
    await userEvent.type(find, "8080");
    await waitFor(() => expect(canvasElement.querySelectorAll(".cm-searchMatch").length).toBe(1));
    await expect(canvas.getByRole("textbox", { name: "Original text" })).toBeVisible();
  },
});
