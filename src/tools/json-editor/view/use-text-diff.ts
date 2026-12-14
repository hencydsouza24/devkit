import { useMemo, useState } from "react";
import { useStore } from "zustand";
import { deriveTextDiffState, type TextDiffState } from "@/lib/text-diff/text-diff-controller";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { CompareOptions } from "@/tools/json-editor/compare-options";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { RECOMPUTE_DELAY_MS } from "@/tools/json-editor/view/use-compare";
import type { TextDiffTab } from "@/tools/json-editor/view/use-compare-view";

export interface TextDiffController {
  options: CompareOptions;
  leftText: string;
  rightText: string;
  state: TextDiffState;
  /** The texts changed and the counts have not caught up yet. */
  pending: boolean;
  /** Writes one side. Resolves to what failed, or null. Never rejects. */
  write(side: "left" | "right", text: string): Promise<string | null>;
}

/**
 * The texts of a tab's two documents and the counts of their differences, which follow a moment
 * after the texts settle. Only the text view mounts it, so with compare off or in the data view
 * nothing here subscribes to a document.
 */
export function useTextDiff(
  runtime: WorkspaceRuntime,
  tab: TextDiffTab,
  recomputeDelayMs: number = RECOMPUTE_DELAY_MS,
) {
  const { documentsStore, compareOptions } = runtime;
  const leftId = tab.left.documentId;
  const rightId = tab.right.documentId;
  const options = useStore(compareOptions, (s) => s.options);
  const leftText = useStore(documentsStore, (s) => s.documents[leftId]?.text ?? "");
  const rightText = useStore(documentsStore, (s) => s.documents[rightId]?.text ?? "");
  const texts = useMemo(() => ({ leftText, rightText }), [leftText, rightText]);
  const debounced = useDebouncedValue(texts, recomputeDelayMs, `${tab.id}:${leftId}:${rightId}`);
  const settled = debounced.value;
  const { ignoreWhitespace, ignoreCase, precision } = options;
  const state = useMemo(
    () => deriveTextDiffState({ ...settled, options: { ignoreWhitespace, ignoreCase, precision } }),
    [settled, ignoreWhitespace, ignoreCase, precision],
  );
  const [position, setPosition] = useState<{ index: number; total: number } | null>(null);

  async function write(side: "left" | "right", text: string): Promise<string | null> {
    try {
      await documentsStore.getState().setText(side === "left" ? leftId : rightId, text);
      return null;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return `Edit failed: ${detail}. The ${side} text may have changed: check it.`;
    }
  }

  const controller: TextDiffController = {
    options,
    leftText,
    rightText,
    state,
    pending: debounced.pending,
    write,
  };
  return { ...controller, position, setPosition };
}
