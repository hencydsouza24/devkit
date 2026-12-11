import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { useStatusStore } from "@/app/shell/status-store";
import { loadFile, pickFileToOpen } from "@/lib/files/files";
import { useShortcuts } from "@/lib/shortcuts/use-shortcuts";
import { toUnifiedPatch } from "@/lib/text-diff/text-diff";
import {
  canWrap,
  deriveTextDiffState,
  hideUnchanged,
  planMerge,
  MAX_WRAP_ROWS,
  type TextDiffState,
} from "@/lib/text-diff/text-diff-controller";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
  useDiffCheckerStore,
  type DiffSide,
  type DiffViewMode,
} from "@/tools/diff-checker/store/diff-checker-store";
import { DiffEditPane, lineCount } from "@/tools/diff-checker/view/diff-edit-pane";
import { Button } from "@/ui/atoms/button/button";
import { Notice } from "@/ui/molecules/notice/notice";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import { StatusBadge, type Status } from "@/ui/atoms/status-badge/status-badge";
import { TextDiffToolbar } from "@/ui/organisms/text-diff-view/text-diff-toolbar";
import { TextDiffView } from "@/ui/organisms/text-diff-view/text-diff-view";

export interface DiffCheckerWorkspaceProps {
  /** Override file picker for stories/tests. */
  onPickFile?: (side: DiffSide) => Promise<{ label: string; text: string } | null>;
  /** Debounce delay in ms before recomputing diff. */
  delayMs?: number;
}

interface Message {
  status: Status;
  text: string;
}

const VIEW_MODES: { value: DiffViewMode; label: string }[] = [
  { value: "edit", label: "Edit" },
  { value: "diff", label: "Diff" },
];

const ALL_FILES_FILTER = [{ name: "All files", extensions: ["*"] }];
const RECOMPUTE_DELAY_MS = 180;
const NO_EXPANSION: ReadonlySet<number> = new Set();

function baseName(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function DiffCheckerWorkspace({
  onPickFile,
  delayMs = RECOMPUTE_DELAY_MS,
}: DiffCheckerWorkspaceProps) {
  const leftText = useDiffCheckerStore((s) => s.leftText);
  const rightText = useDiffCheckerStore((s) => s.rightText);
  const leftLabel = useDiffCheckerStore((s) => s.leftLabel);
  const rightLabel = useDiffCheckerStore((s) => s.rightLabel);
  const viewMode = useDiffCheckerStore((s) => s.viewMode);
  const options = useDiffCheckerStore((s) => s.options);
  const undoStack = useDiffCheckerStore((s) => s.undoStack);

  const setSideText = useDiffCheckerStore((s) => s.setSideText);
  const setSideFile = useDiffCheckerStore((s) => s.setSideFile);
  const setViewMode = useDiffCheckerStore((s) => s.setViewMode);
  const updateOptions = useDiffCheckerStore((s) => s.updateOptions);
  const swap = useDiffCheckerStore((s) => s.swap);
  const clear = useDiffCheckerStore((s) => s.clear);
  const applyMerge = useDiffCheckerStore((s) => s.applyMerge);
  const undoMergeStore = useDiffCheckerStore((s) => s.undoMerge);

  const [message, setMessage] = useState<Message | null>(null);
  const [cursor, setCursor] = useState<{
    state: TextDiffState;
    active: number | null;
    expanded: ReadonlySet<number>;
  } | null>(null);

  const texts = useMemo(() => ({ leftText, rightText }), [leftText, rightText]);
  const debounced = useDebouncedValue(texts, delayMs, viewMode);
  const settled = debounced.value;

  const { ignoreWhitespace, ignoreCase, precision } = options;
  const state = useMemo(
    () =>
      deriveTextDiffState({
        ...settled,
        options: { ignoreWhitespace, ignoreCase, precision },
      }),
    [settled, ignoreWhitespace, ignoreCase, precision],
  );

  const ownCursor =
    cursor && cursor.state === state
      ? cursor
      : { state, active: null as number | null, expanded: NO_EXPANSION };
  const result = state.status === "ready" ? state.result : null;
  const rows = useMemo(
    () => (result ? hideUnchanged(result.rows, options.hideUnchanged, ownCursor.expanded) : []),
    [result, options.hideUnchanged, ownCursor.expanded],
  );
  const totalHunks = result?.hunks.length ?? 0;
  const wrapAllowed = result !== null && canWrap(result);
  const wrapUnavailable =
    result && !wrapAllowed
      ? `Wrap needs ${MAX_WRAP_ROWS.toLocaleString("en-US")} rows or fewer`
      : undefined;

  function stepHunk(delta: 1 | -1) {
    if (totalHunks === 0) return;
    const from = ownCursor.active ?? (delta === 1 ? -1 : 0);
    setCursor({ ...ownCursor, active: (from + delta + totalHunks) % totalHunks });
  }

  function expandCollapsed(firstRowIndex: number) {
    setCursor({ ...ownCursor, expanded: new Set(ownCursor.expanded).add(firstRowIndex) });
  }

  useEffect(() => {
    const items = [];
    if (state.status === "unavailable") {
      items.push({ id: "diff-status", label: "Too large to diff", status: "error" as const });
    } else if (debounced.pending) {
      items.push({ id: "diff-status", label: "Comparing…", status: "pending" as const });
    } else if (result) {
      const { added, removed, changed } = result.counts;
      const total = added + removed + changed;
      items.push({
        id: "diff-status",
        label: total === 0 ? "Identical" : `+${added}  -${removed}  ~${changed}`,
        status: "valid" as const,
      });
    }
    items.push({
      id: "diff-lines",
      label: `${lineCount(leftText)} / ${lineCount(rightText)} lines`,
      status: "valid" as const,
    });
    useStatusStore.getState().setItems(items);
  }, [state.status, debounced.pending, result, leftText, rightText]);

  useShortcuts([
    {
      combo: "Mod+Enter",
      description: "Toggle Edit / Diff view",
      run: () => setViewMode(viewMode === "edit" ? "diff" : "edit"),
    },
    {
      combo: "Alt+ArrowDown",
      description: "Next difference",
      run: () => {
        if (viewMode === "diff") stepHunk(1);
      },
    },
    {
      combo: "Alt+ArrowUp",
      description: "Previous difference",
      run: () => {
        if (viewMode === "diff") stepHunk(-1);
      },
    },
  ]);

  async function openSideFile(side: DiffSide) {
    setMessage(null);
    try {
      if (onPickFile) {
        const picked = await onPickFile(side);
        if (picked) setSideFile(side, picked.label, picked.text);
        return;
      }
      if (!isTauri()) {
        setMessage({ status: "error", text: "File picker is only available in the desktop app" });
        return;
      }
      const path = await pickFileToOpen(ALL_FILES_FILTER);
      if (path === null) return;
      const loaded = await loadFile(path);
      setSideFile(side, baseName(loaded.path), loaded.text);
    } catch (error) {
      setMessage({ status: "error", text: `Could not open file: ${errorText(error)}` });
    }
  }

  function handleMerge(hunkId: number, direction: "toLeft" | "toRight") {
    const plan = planMerge({
      state,
      current: { leftText, rightText },
      hunkId,
      direction,
    });
    if (!plan.ok) {
      setMessage({ status: "error", text: plan.message });
      return;
    }
    const side: DiffSide = direction === "toRight" ? "right" : "left";
    applyMerge(side, side === "right" ? plan.right : plan.left);
    setMessage(null);
  }

  function handleUndoMerge() {
    const outcome = undoMergeStore();
    if (!outcome.ok) setMessage({ status: "error", text: outcome.message });
    else setMessage(null);
  }

  async function copyPatch() {
    try {
      const patch = toUnifiedPatch(leftText, rightText, {
        left: leftLabel,
        right: rightLabel,
      });
      await navigator.clipboard.writeText(patch);
      setMessage({ status: "valid", text: "Patch copied to clipboard" });
    } catch (error) {
      setMessage({ status: "error", text: `Could not copy patch: ${errorText(error)}` });
    }
  }

  const latestUndo = undoStack[0];
  const canSwapOrClear = leftText !== "" || rightText !== "";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          ariaLabel="Diff checker mode"
          value={viewMode}
          options={VIEW_MODES}
          onChange={setViewMode}
        />
        {viewMode === "edit" ? (
          <Button size="sm" onClick={() => setViewMode("diff")}>
            Find difference
          </Button>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          disabled={!canSwapOrClear}
          onClick={() => {
            swap();
            setMessage(null);
          }}
        >
          Swap sides
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!canSwapOrClear}
          onClick={() => {
            clear();
            setMessage(null);
          }}
        >
          Clear all
        </Button>

        {viewMode === "diff" && result ? (
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs text-ink-muted">
              {totalHunks === 0
                ? "No differences"
                : `${ownCursor.active !== null ? `${ownCursor.active + 1} / ` : ""}${totalHunks} ${totalHunks === 1 ? "change" : "changes"}`}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={totalHunks === 0}
              onClick={() => stepHunk(-1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={totalHunks === 0}
              onClick={() => stepHunk(1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>

      {viewMode === "diff" ? (
        <TextDiffToolbar
          options={options}
          onChange={updateOptions}
          wrapUnavailable={wrapUnavailable}
          copyDisabled={!result}
          onCopyPatch={() => void copyPatch()}
        />
      ) : null}

      {latestUndo && viewMode === "diff" ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-control border border-rule bg-panel px-3 py-2 text-xs text-ink"
        >
          <span>
            Merged change into {latestUndo.side === "left" ? leftLabel : rightLabel} ({undoStack.length} in undo history)
          </span>
          <Button variant="secondary" size="sm" onClick={handleUndoMerge}>
            Undo merge
          </Button>
        </div>
      ) : null}

      {message ? (
        <Notice status={message.status} message={message.text} onDismiss={() => setMessage(null)} />
      ) : null}

      {viewMode === "edit" ? (
        <div className="flex min-h-0 flex-1 gap-5">
          {(["left", "right"] as const).map((side) => (
            <DiffEditPane
              key={side}
              label={side === "left" ? leftLabel : rightLabel}
              text={side === "left" ? leftText : rightText}
              onChange={(text) => setSideText(side, text)}
              onOpenFile={() => void openSideFile(side)}
              onClear={() => clear(side)}
            />
          ))}
        </div>
      ) : state.status === "unavailable" ? (
        <div role="alert" className="rounded-panel border border-rule bg-panel p-4">
          <StatusBadge status="error" label={state.reason} />
        </div>
      ) : (
        <TextDiffView
          rows={rows}
          layout={options.layout}
          wrap={options.wrap && wrapAllowed}
          activeHunkId={ownCursor.active}
          mergeDisabledReason={
            debounced.pending ? "Comparing: merging is available once the diff is up to date" : undefined
          }
          onMerge={handleMerge}
          onExpandCollapsed={expandCollapsed}
          ariaLabel="Text differences"
        />
      )}
    </div>
  );
}
