import { Suspense, use, useEffect, useState } from "react";
import { useStore } from "zustand";
import { expect, fn, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { useCompare } from "./use-compare";
import { createStoryRuntime, resetHarness } from "./workspace-story-support";
import { Button } from "@/ui/atoms/button/button";

interface ProbeProps {
  /** Called after every commit of the component that calls `useCompare`. */
  onCommit(): void;
  /** Whether the text view is showing, which pauses the data compare. */
  paused?: boolean;
}

function Probe({ loading, onCommit, paused }: ProbeProps & { loading: Promise<WorkspaceRuntime> }) {
  const runtime = use(loading);
  const layout = useStore(runtime.tabsStore, (state) => state.layout);
  const tab = layout.tabs.find((item) => item.id === layout.activeTabId);
  const compare = useCompare(runtime, tab, 50, paused);
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    onCommit();
  });
  return (
    <div className="flex gap-2 p-4">
      <Button
        variant="secondary"
        onClick={() => void compare.setEnabled(true)}
      >
        Enable compare
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          if (!tab) return;
          setTyped(typed + 1);
          void runtime.documentsStore.getState().setText(tab.left.documentId, `{"n":${typed}}`);
        }}
      >
        Type in the left document
      </Button>
      <output aria-label="Compare status">{compare.state.status}</output>
    </div>
  );
}

function Harness({ onCommit, paused }: ProbeProps) {
  const [loading] = useState(() => createStoryRuntime({}));
  return (
    <Suspense fallback={<p>Loading</p>}>
      <Probe loading={loading} onCommit={onCommit} paused={paused} />
    </Suspense>
  );
}

const meta = preview.meta({
  component: Harness,
  args: { onCommit: fn() },
  beforeEach: resetHarness,
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

export const TypingDoesNotRenderWhileCompareIsOff = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const type = await canvas.findByRole("button", { name: "Type in the left document" });
    await settle();
    const before = (args.onCommit as ReturnType<typeof fn>).mock.calls.length;
    for (let i = 0; i < 5; i++) await userEvent.click(type);
    await settle();
    await expect(canvas.getByLabelText("Compare status")).toHaveTextContent("off");
    // The clicks themselves re-render the probe through its own `typed` state, once each:
    // compare adds nothing on top, neither on a keystroke nor 50 ms later when a debounce would settle.
    await expect((args.onCommit as ReturnType<typeof fn>).mock.calls.length - before).toBe(5);
  },
});

export const TypingRendersWhileCompareIsOn = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Enable compare" }));
    await waitFor(() => expect(canvas.getByLabelText("Compare status")).not.toHaveTextContent("off"));
    await settle();
    const type = canvas.getByRole("button", { name: "Type in the left document" });
    const before = (args.onCommit as ReturnType<typeof fn>).mock.calls.length;
    for (let i = 0; i < 5; i++) await userEvent.click(type);
    await settle();
    // Two commits per click (the probe's state, the subscribed text) plus the settled debounce.
    await expect((args.onCommit as ReturnType<typeof fn>).mock.calls.length - before).toBeGreaterThan(5);
  },
});

export const TypingDoesNotRenderWhileTheTextViewPausesCompare = meta.story({
  args: { paused: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Enable compare" }));
    await settle();
    const type = canvas.getByRole("button", { name: "Type in the left document" });
    const before = (args.onCommit as ReturnType<typeof fn>).mock.calls.length;
    for (let i = 0; i < 5; i++) await userEvent.click(type);
    await settle();
    // Compare is on but paused: it neither subscribes to the texts nor computes, so only the probe's own state renders.
    await expect(canvas.getByLabelText("Compare status")).toHaveTextContent("off");
    await expect((args.onCommit as ReturnType<typeof fn>).mock.calls.length - before).toBe(5);
  },
});
