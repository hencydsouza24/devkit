import { useRef, useState } from "react";
import { expect, waitFor, within, type userEvent as UserEventApi } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Button } from "@/ui/atoms/button/button";
import { JsonEditor, type EditorMode, type JsonPath } from "./json-editor";

const TEXT = '{"a":1,"b":2,"c":3}';

// Result 0 marks "a", result 1 marks "b": the host's compare result changing under the editor.
const results: ((path: JsonPath) => string | undefined)[] = [
  (path) => (path.join(".") === "a" ? "diff-added" : undefined),
  (path) => (path.join(".") === "b" ? "diff-changed" : undefined),
];

function Harness({ gapMs }: { gapMs: number }) {
  const [mode, setMode] = useState<EditorMode>("text");
  const [result, setResult] = useState(0);
  const [text, setText] = useState(TEXT);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            setMode("tree");
            setTimeout(() => setResult(1), gapMs);
          }}
        >
          Tree then new result
        </Button>
        <Button variant="secondary" onClick={() => setResult(1)}>
          New result
        </Button>
        <Button variant="secondary" onClick={() => setMode("tree")}>
          Tree mode
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <JsonEditor
          text={text}
          mode={mode}
          ariaLabel="Decorated document"
          onModeChange={setMode}
          decorate={results[result]}
          decorationKey={result}
          onTextChange={(next) => {
            setText(next);
            // The host recomputes its result a debounce after the text changes.
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setResult(1), 300);
          }}
        />
      </div>
    </div>
  );
}

const meta = preview.meta({
  component: Harness,
  parameters: {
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

const decorated = (root: Element) =>
  [...root.querySelectorAll('[class*="diff-"]')].map(
    (node) => `${node.getAttribute("data-path")}:${[...node.classList].filter((c) => c.startsWith("diff-")).join()}`,
  );

async function waitForNewResult(
  canvas: ReturnType<typeof within>,
  root: HTMLElement,
  userEvent: Pick<typeof UserEventApi, "click">,
  gapMs: number,
) {
  await canvas.findByRole("textbox", { name: "Decorated document" });
  await userEvent.click(canvas.getByRole("button", { name: "Tree then new result" }));
  await waitFor(() => expect(root.querySelector(".jse-tree-mode")).not.toBeNull());
  await new Promise((resolve) => setTimeout(resolve, gapMs + 600));
  await expect(decorated(root)).toEqual(["%2Fb:diff-changed"]);
}

export const NewResultRightAfterTheTreeMounts = meta.story({
  args: { gapMs: 0 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForNewResult(canvas, canvasElement, userEvent, 0);
  },
});

export const NewResult50MsAfterTheTreeMounts = meta.story({
  args: { gapMs: 50 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForNewResult(canvas, canvasElement, userEvent, 50);
  },
});

export const NewResult150MsAfterTheTreeMounts = meta.story({
  args: { gapMs: 150 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForNewResult(canvas, canvasElement, userEvent, 150);
  },
});

export const NewResult400MsAfterTheTreeMounts = meta.story({
  args: { gapMs: 400 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForNewResult(canvas, canvasElement, userEvent, 400);
  },
});

export const NewResultWhileInTextModeThenTree = meta.story({
  args: { gapMs: 0 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByRole("textbox", { name: "Decorated document" });
    await userEvent.click(canvas.getByRole("button", { name: "New result" }));
    await userEvent.click(canvas.getByRole("button", { name: "Tree mode" }));
    await waitFor(() => expect(decorated(canvasElement)).toEqual(["%2Fb:diff-changed"]));
  },
});

export const TypeThenSwitchToTreeBeforeTheResultSettles = meta.story({
  args: { gapMs: 0 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const editor = await canvas.findByRole("textbox", { name: "Decorated document" });
    await userEvent.click(editor);
    await userEvent.keyboard("{Home}{ArrowRight}");
    await userEvent.keyboard(" ");
    await userEvent.click(canvas.getByRole("button", { name: "Tree mode" }));
    await waitFor(() => expect(canvasElement.querySelector(".jse-tree-mode")).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await expect(decorated(canvasElement)).toEqual(["%2Fb:diff-changed"]);
  },
});
