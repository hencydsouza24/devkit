import { useImperativeHandle } from "react";
import type { JsonEditorProps } from "@/tools/json-editor/editor/json-editor";

const LARGE_CHARS = 100_000;

/** A textarea with the engine's props, so these stories never load the real engine. */
export function FakeEditor({ text, mode, ariaLabel, readOnly, onTextChange, ref }: JsonEditorProps) {
  const large = text.length > LARGE_CHARS;
  useImperativeHandle(ref, () => ({
    expand: async () => {},
    scrollTo: async () => {},
    focus: () => {},
  }));
  return (
    <textarea
      aria-label={ariaLabel}
      data-mode={mode}
      readOnly={readOnly || large}
      value={large ? `(${text.length} characters)` : text}
      onChange={(event) => onTextChange(event.target.value)}
      className="min-h-0 w-full flex-1 resize-none bg-panel p-3 font-mono text-sm text-ink"
    />
  );
}
