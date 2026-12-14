import { historyField } from "@codemirror/commands";
import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

type Side = "left" | "right";

interface Kept {
  text: string;
  history: unknown;
}

/** Oldest first. Each history is itself bounded by the editor. */
const kept = new Map<string, Partial<Record<Side, Kept>>>();
const MAX_KEPT = 10;

const snapshot = (view: EditorView): Kept => ({
  text: view.state.doc.toString(),
  history: view.state.field(historyField),
});

export function keepHistory(key: string | undefined, left: EditorView | null, right: EditorView): void {
  if (key === undefined) return;
  kept.delete(key);
  kept.set(key, { left: left ? snapshot(left) : undefined, right: snapshot(right) });
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!);
}

/** The saved history, only if the text is still the one it was recorded against. */
export function keptHistory(key: string | undefined, side: Side, text: string): Extension {
  const saved = key === undefined ? undefined : kept.get(key)?.[side];
  if (!saved || saved.text !== text.replace(/\r\n?/g, "\n")) return [];
  return historyField.init(() => saved.history as never);
}
