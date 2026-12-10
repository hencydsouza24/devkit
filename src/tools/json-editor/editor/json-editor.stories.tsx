import { jsonrepair } from "jsonrepair";
import { useRef, useState } from "react";
import { expect, fn, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Button } from "@/ui/button/button";
import {
  JsonEditor,
  type EditorMode,
  type JsonEditorHandle,
  type JsonPath,
} from "./json-editor";

interface HarnessProps {
  initialText: string;
  initialMode?: EditorMode;
  decorate?: (path: JsonPath) => string | undefined;
  revealPath?: JsonPath;
  repair?: boolean;
  decorateOnDemand?: boolean;
  onTextChange?: (text: string) => void;
}

function Harness({
  initialText,
  initialMode = "text",
  decorate,
  revealPath,
  repair = false,
  decorateOnDemand = false,
  onTextChange,
}: HarnessProps) {
  const [text, setText] = useState(initialText);
  const [marked, setMarked] = useState(false);
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const editor = useRef<JsonEditorHandle>(null);

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setMode("text")}>
          Text mode
        </Button>
        <Button variant="secondary" onClick={() => setMode("tree")}>
          Tree mode
        </Button>
        <Button variant="secondary" onClick={() => editor.current?.focus()}>
          Focus editor
        </Button>
        {decorateOnDemand ? (
          <Button variant="secondary" onClick={() => setMarked(true)}>
            Mark changes
          </Button>
        ) : null}
        {repair ? (
          <Button variant="secondary" onClick={() => setText(jsonrepair(text))}>
            Repair
          </Button>
        ) : null}
        {revealPath ? (
          <Button
            variant="secondary"
            onClick={async () => {
              await editor.current?.expand(revealPath);
              await editor.current?.scrollTo(revealPath);
            }}
          >
            Reveal
          </Button>
        ) : null}
      </div>
      <output aria-label="Current text" className="sr-only">
        {text}
      </output>
      <div className="min-h-0 flex-1">
        <JsonEditor
          ref={editor}
          text={text}
          mode={mode}
          ariaLabel="Spike document"
          onModeChange={setMode}
          decorate={
            decorateOnDemand ? (marked ? decorate : undefined) : decorate
          }
          onTextChange={(next) => {
            setText(next);
            onTextChange?.(next);
          }}
        />
      </div>
    </div>
  );
}

const meta = preview.meta({
  component: Harness,
  parameters: {
    // vanilla-jsoneditor renders these two violations in its own tree markup
    // (treeitem nodes without a tree/group parent, labelled presentational
    // icons). They are upstream and not fixable from the adapter.
    a11y: {
      config: {
        rules: [
          { id: "aria-required-parent", enabled: false },
          { id: "presentation-role-conflict", enabled: false },
        ],
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="h-80 w-[40rem] p-4">
        <Story />
      </div>
    ),
  ],
});

const undoChord =
  typeof navigator !== "undefined" && navigator.platform.includes("Mac")
    ? "{Meta>}z{/Meta}"
    : "{Control>}z{/Control}";

export const UndoAcrossModeSwitch = meta.story({
  args: { initialText: '{"a":1}', initialMode: "text" },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const output = canvas.getByLabelText("Current text");
    const modeNow = () =>
      canvasElement.querySelector(".jse-tree-mode") ? "tree" : "text";
    const undo = async () => {
      await userEvent.click(
        canvas.getByRole("button", { name: "Focus editor" }),
      );
      await userEvent.keyboard(undoChord);
    };

    const editor = await canvas.findByRole("textbox", {
      name: "Spike document",
    });
    await userEvent.click(editor);
    await userEvent.keyboard("{Home}{ArrowRight>6/}2");
    await waitFor(() => expect(output.textContent).toBe('{"a":12}'));

    await userEvent.click(canvas.getByRole("button", { name: "Tree mode" }));
    await waitFor(() => expect(modeNow()).toBe("tree"));
    await userEvent.click(canvas.getByRole("button", { name: "Text mode" }));
    await waitFor(() => expect(modeNow()).toBe("text"));

    // Each mode switch is one history step: undo walks back through both
    // switches, then reverts the edit itself.
    await undo();
    await waitFor(() => expect(modeNow()).toBe("tree"));
    await undo();
    await waitFor(() => expect(modeNow()).toBe("text"));
    await undo();
    await waitFor(() => expect(output.textContent).toBe('{"a":1}'));
  },
});

export const DecorationAndScroll = meta.story({
  args: {
    initialMode: "tree",
    initialText: JSON.stringify({
      a: Array.from({ length: 60 }, (_, i) => i),
      z: { b: { deep: "found me" } },
    }),
    decorate: (path) => (path.join(".") === "a" ? "diff-added" : undefined),
    revealPath: ["z", "b", "deep"],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector(".diff-added")).not.toBeNull(),
    );
    const inView = (el: Element) => {
      const box = el.getBoundingClientRect();
      const frame = canvasElement
        .querySelector(".jse-contents")!
        .getBoundingClientRect();
      return box.top >= frame.top && box.bottom <= frame.bottom;
    };
    const before = canvas.queryByText("deep");
    await expect(before === null || !inView(before)).toBe(true);

    await userEvent.click(canvas.getByRole("button", { name: "Reveal" }));
    const key = await canvas.findByText("deep");
    await waitFor(() => expect(inView(key)).toBe(true));
  },
});

export const DecorationUpdatesLater = meta.story({
  args: {
    initialMode: "tree",
    initialText: '{"a":1,"b":2}',
    decorate: (path) => (path.join(".") === "b" ? "diff-changed" : undefined),
    decorateOnDemand: true,
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByText("b");
    await expect(canvasElement.querySelector(".diff-changed")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Mark changes" }));
    await waitFor(() =>
      expect(canvasElement.querySelector(".diff-changed")).not.toBeNull(),
    );
  },
});

export const LosslessRoundTrip = meta.story({
  args: {
    initialMode: "tree",
    initialText: '{"n":12345678901234567890,"p":1.10,"k":"v"}',
    onTextChange: fn(),
  },
  play: async ({ args, canvas, userEvent }) => {
    await canvas.findByText("12345678901234567890");
    const value = canvas.getByText("v");
    await userEvent.click(value);
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Control>}a{/Control}w{Enter}");
    await waitFor(() => expect(args.onTextChange).toHaveBeenCalled());
    const text = lastCall(args.onTextChange as ReturnType<typeof fn>);
    await expect(text).toContain("12345678901234567890");
    await expect(text).toContain("1.10");
    await expect(text).toContain('"w"');
  },
});

function lastCall(spy: ReturnType<typeof fn>): string {
  const calls = spy.mock.calls;
  return String(calls[calls.length - 1][0]);
}

export const DuplicateKeysLastWins = meta.story({
  args: {
    initialMode: "tree",
    initialText: '{"a":1,"a":2}',
    onTextChange: fn(),
  },
  play: async ({ canvas }) => {
    await canvas.findByText("a");
    await expect(canvas.getByText("2")).toBeVisible();
    await expect(canvas.queryByText("1")).toBeNull();
  },
});

export const NdjsonViaRepair = meta.story({
  args: {
    initialMode: "text",
    initialText: '{"a":1}\n{"a":2}',
    repair: true,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Repair" }));
    await userEvent.click(canvas.getByRole("button", { name: "Tree mode" }));
    await expect(await canvas.findByText("2 items")).toBeVisible();
  },
});

export const ErrorLineAndColumn = meta.story({
  args: {
    initialMode: "text",
    initialText: '{\n  "a": 1,\n  "b": }',
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector(".jse-message")).not.toBeNull(),
    );
    await expect(canvasElement.querySelector(".jse-message")).toHaveTextContent(
      /line 3 column 8/,
    );
  },
});
