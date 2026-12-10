import { useMemo, useState } from "react";
import { useStore } from "zustand";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { CompareOptions } from "@/tools/json-editor/compare-options";
import type { CollapsedRow, DiffRow, TextDiffOptions } from "@/tools/json-editor/logic/text-diff";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { TextDiffTab } from "@/tools/json-editor/view/use-compare-view";
import {
  canWrap,
  deriveTextDiffState,
  hideUnchanged,
  planMerge,
  type TextDiffState,
} from "@/tools/json-editor/view/text-diff-controller";
import { RECOMPUTE_DELAY_MS } from "@/tools/json-editor/view/use-compare";

export interface TextDiffController {
  options: CompareOptions;
  state: TextDiffState;
  /** The texts changed and the diff has not caught up yet. */
  pending: boolean;
  rows: (DiffRow | CollapsedRow)[];
  wrapAllowed: boolean;
  activeHunkId: number | null;
  position: { index: number; total: number } | null;
  next(): void;
  previous(): void;
  expand(firstRowIndex: number): void;
  /** Resolves to why nothing was merged, or null once both documents hold the merged text. */
  merge(hunkId: number, direction: "toLeft" | "toRight"): Promise<string | null>;
}

const NO_EXPANSION: ReadonlySet<number> = new Set();

interface Cursor {
  state: TextDiffState;
  active: number | null;
  expanded: ReadonlySet<number>;
}

/**
 * The text diff of a tab's two documents. It follows the texts a moment after they settle,
 * never on the keystroke path. Only the text view mounts it, so with compare off or in the
 * data view nothing here subscribes to a document.
 */
export function useTextDiff(
  runtime: WorkspaceRuntime,
  tab: TextDiffTab,
  recomputeDelayMs: number = RECOMPUTE_DELAY_MS,
): TextDiffController {
  const { documentsStore, compareOptions } = runtime;
  const leftId = tab.left.documentId;
  const rightId = tab.right.documentId;
  const options = useStore(compareOptions, (s) => s.options);
  const leftText = useStore(documentsStore, (s) => (s.documents[leftId]?.text ?? ""));
  const rightText = useStore(documentsStore, (s) => (s.documents[rightId]?.text ?? ""));
  const texts = useMemo(() => ({ leftText, rightText }), [leftText, rightText]);
  const debounced = useDebouncedValue(texts, recomputeDelayMs, `${tab.id}:${leftId}:${rightId}`);
  const settled = debounced.value;
  const { ignoreWhitespace, ignoreCase, precision } = options;
  const state = useMemo(() => {
    const diffOptions: TextDiffOptions = { ignoreWhitespace, ignoreCase, precision };
    return deriveTextDiffState({ ...settled, options: diffOptions });
  }, [settled, ignoreWhitespace, ignoreCase, precision]);

  // What the user opened or selected belongs to one result: a new result starts clean.
  const [cursor, setCursor] = useState<Cursor>({ state, active: null, expanded: NO_EXPANSION });
  const own = cursor.state === state ? cursor : { state, active: null, expanded: NO_EXPANSION };
  const result = state?.status === "ready" ? state.result : null;
  const rows = useMemo(
    () => (result ? hideUnchanged(result.rows, options.hideUnchanged, own.expanded) : []),
    [result, options.hideUnchanged, own.expanded],
  );
  const total = result?.hunks.length ?? 0;
  const position = own.active === null || !result ? null : { index: own.active, total };

  function step(delta: 1 | -1) {
    if (total === 0) return;
    const from = own.active ?? (delta === 1 ? -1 : 0);
    setCursor({ ...own, active: (from + delta + total) % total });
  }

  function expand(firstRowIndex: number) {
    setCursor({ ...own, expanded: new Set(own.expanded).add(firstRowIndex) });
  }

  async function merge(hunkId: number, direction: "toLeft" | "toRight"): Promise<string | null> {
    const documents = documentsStore.getState().documents;
    const current = { leftText: documents[leftId]?.text ?? "", rightText: documents[rightId]?.text ?? "" };
    const plan = planMerge({ state, current, hunkId, direction });
    if (!plan.ok) return plan.message;
    const { setText } = documentsStore.getState();
    // Only the destination differs; the source is not rewritten, so it does not turn dirty.
    await Promise.all([
      plan.left === current.leftText ? undefined : setText(leftId, plan.left),
      plan.right === current.rightText ? undefined : setText(rightId, plan.right),
    ]);
    return null;
  }

  return {
    options,
    state,
    pending: debounced.pending,
    rows,
    wrapAllowed: result !== null && canWrap(result),
    activeHunkId: own.active,
    position,
    next: () => step(1),
    previous: () => step(-1),
    expand,
    merge,
  };
}
