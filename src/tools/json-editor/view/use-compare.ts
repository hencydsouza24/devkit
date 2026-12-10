import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useStore } from "zustand";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { JsonEditorHandle, JsonPath } from "@/tools/json-editor/editor/json-editor";
import type { DiffEntry } from "@/tools/json-editor/logic/compare";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { TabLayout } from "@/tools/json-editor/store/layout";
import { setCompare, setPanelMode, type PanelSide } from "@/tools/json-editor/store/layout-edit";
import {
  decorationKeyOf,
  deriveCompareState,
  diffClassName,
  orderEntries,
  type CompareState,
} from "@/tools/json-editor/view/compare-controller";

const RECOMPUTE_DELAY_MS = 300;

type Decorate = (path: JsonPath) => string | undefined;
type Targets = Record<PanelSide, JsonPath | null>;

export interface CompareController {
  enabled: boolean;
  state: CompareState;
  position: { index: number; total: number } | null;
  decorationKey: number;
  decorate: Record<PanelSide, Decorate | undefined>;
  handles: Record<PanelSide, RefObject<JsonEditorHandle | null>>;
  setEnabled(on: boolean): Promise<void>;
  next(): void;
  previous(): void;
}

type Handles = CompareController["handles"];

async function reveal(handles: Handles, targets: Targets): Promise<void> {
  await Promise.all(
    (["left", "right"] as const).map(async (side) => {
      const path = targets[side];
      const handle = handles[side].current;
      if (!path || !handle) return;
      try {
        await handle.expand(path);
        await handle.scrollTo(path);
      } catch {
        // The row can be gone by the time the engine answers; navigation just stops there.
      }
    }),
  );
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export function useCompare(runtime: WorkspaceRuntime, tab: TabLayout | undefined): CompareController {
  const { tabsStore, documentsStore, ops } = runtime;
  const leftId = tab?.left.documentId;
  const rightId = tab?.right?.documentId;
  const leftText = useStore(documentsStore, (s) => (leftId ? (s.documents[leftId]?.text ?? "") : ""));
  const rightText = useStore(documentsStore, (s) => (rightId ? (s.documents[rightId]?.text ?? "") : ""));
  const enabled = Boolean(tab?.right && tab.compare);
  const texts = useMemo(() => ({ leftText, rightText }), [leftText, rightText]);
  const settled = useDebouncedValue(texts, RECOMPUTE_DELAY_MS, `${tab?.id}:${leftId}:${rightId}`);
  const state = useMemo(() => deriveCompareState({ enabled, ...settled }), [enabled, settled]);
  const ordered = useMemo(
    () => (state.status === "ready" ? orderEntries(state.result.entries) : []),
    [state],
  );

  const [cursor, setCursor] = useState<{ state: CompareState; index: number | null }>({ state, index: null });
  const current = cursor.state === state ? cursor.index : null;
  const position = current === null ? null : { index: current, total: ordered.length };

  const leftHandle = useRef<JsonEditorHandle>(null);
  const rightHandle = useRef<JsonEditorHandle>(null);
  const handles = useMemo<Handles>(() => ({ left: leftHandle, right: rightHandle }), []);
  const pendingReveal = useRef<Targets | null>(null);
  const leftMode = tab?.left.mode;
  const rightMode = tab?.right?.mode;

  // A panel switched to tree mode by a jump is not ready until the engine has rendered it.
  useEffect(() => {
    const targets = pendingReveal.current;
    if (!targets) return;
    pendingReveal.current = null;
    void nextFrame().then(() => reveal(handles, targets));
  }, [leftMode, rightMode, handles]);

  function goTo(entry: DiffEntry) {
    if (!tab) return;
    const targets: Targets = {
      left: entry.leftPath,
      right: tab.right ? entry.rightPath : null,
    };
    let layout = tabsStore.getState().layout;
    let switched = false;
    const modes = { left: leftMode, right: rightMode };
    for (const side of ["left", "right"] as const) {
      if (targets[side] && modes[side] === "text") {
        layout = setPanelMode(layout, { tabId: tab.id, side }, "tree");
        switched = true;
      }
    }
    if (switched) {
      pendingReveal.current = targets;
      tabsStore.getState().setLayout(layout);
    } else {
      void reveal(handles, targets);
    }
  }

  function step(delta: 1 | -1) {
    const count = ordered.length;
    if (count === 0) return;
    const from = current ?? (delta === 1 ? -1 : 0);
    const index = (from + delta + count) % count;
    const entry = ordered[index];
    if (!entry) return;
    setCursor({ state, index });
    goTo(entry);
  }

  const decorate = useMemo<CompareController["decorate"]>(
    () =>
      state.status === "ready"
        ? {
            left: (path) => diffClassName(state.leftIndex(path)),
            right: (path) => diffClassName(state.rightIndex(path)),
          }
        : { left: undefined, right: undefined },
    [state],
  );

  async function setEnabled(on: boolean) {
    if (!tab) return;
    if (on && !tab.right) await ops.addRightPanel(tab.id);
    tabsStore.getState().setLayout(setCompare(tabsStore.getState().layout, tab.id, on));
  }

  return {
    enabled,
    state,
    position,
    decorationKey: decorationKeyOf(state),
    decorate,
    handles,
    setEnabled,
    next: () => step(1),
    previous: () => step(-1),
  };
}
