import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStatusStore } from "@/app/shell/status-store";
import { loadFile, pickFileToOpen } from "@/lib/files/files";
import { formatSize } from "@/lib/files/format-size";
import { byteLength } from "@/lib/files/size";
import { useShortcuts } from "@/lib/shortcuts/use-shortcuts";
import { toUnifiedPatch } from "@/lib/text-diff/text-diff";
import { deriveTextDiffState } from "@/lib/text-diff/text-diff-controller";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useDiffCheckerStore, type DiffSide } from "@/tools/diff-checker/store/diff-checker-store";
import { Button } from "@/ui/atoms/button/button";
import { StatusBadge, type Status } from "@/ui/atoms/status-badge/status-badge";
import { DiffSummary } from "@/ui/molecules/diff-summary/diff-summary";
import { Notice } from "@/ui/molecules/notice/notice";
import { MergeView, type MergeViewHandle } from "@/ui/organisms/merge-view/merge-view";
import { TextDiffToolbar } from "@/ui/organisms/merge-view/text-diff-toolbar";

export interface DiffCheckerWorkspaceProps {
  /** Override file picker for stories/tests. */
  onPickFile?: (side: DiffSide) => Promise<{ label: string; text: string } | null>;
  /** Debounce delay in ms before the counts are recomputed. */
  delayMs?: number;
}

interface Message {
  status: Status;
  text: string;
}

const SIDES = ["left", "right"] as const;
const ALL_FILES_FILTER = [{ name: "All files", extensions: ["*"] }];
const RECOMPUTE_DELAY_MS = 180;

function lineCount(text: string): number {
  return text === "" ? 0 : text.split(/\r\n|\n|\r/).length;
}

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
  const options = useDiffCheckerStore((s) => s.options);
  const setSideText = useDiffCheckerStore((s) => s.setSideText);
  const setSideFile = useDiffCheckerStore((s) => s.setSideFile);
  const updateOptions = useDiffCheckerStore((s) => s.updateOptions);
  const swap = useDiffCheckerStore((s) => s.swap);
  const clear = useDiffCheckerStore((s) => s.clear);

  const [message, setMessage] = useState<Message | null>(null);
  const [position, setPosition] = useState<{ index: number; total: number } | null>(null);
  const view = useRef<MergeViewHandle>(null);

  const texts = useMemo(() => ({ leftText, rightText }), [leftText, rightText]);
  const debounced = useDebouncedValue(texts, delayMs, "diff-checker");
  const settled = debounced.value;
  const { ignoreWhitespace, ignoreCase, precision } = options;
  const state = useMemo(
    () => deriveTextDiffState({ ...settled, options: { ignoreWhitespace, ignoreCase, precision } }),
    [settled, ignoreWhitespace, ignoreCase, precision],
  );
  const result = state.status === "ready" ? state.result : null;
  const empty = leftText === "" && rightText === "";

  useEffect(() => {
    const items = [];
    if (state.status === "unavailable") {
      items.push({ id: "diff-status", label: "Too large to diff", status: "error" as const });
    } else if (debounced.pending) {
      items.push({ id: "diff-status", label: "Comparing…", status: "pending" as const });
    } else if (result && !empty) {
      const { added, removed, changed } = result.counts;
      items.push({
        id: "diff-status",
        label: added + removed + changed === 0 ? "Identical" : `+${added}  -${removed}  ~${changed}`,
        status: "valid" as const,
      });
    }
    items.push({
      id: "diff-lines",
      label: `${lineCount(leftText)} / ${lineCount(rightText)} lines`,
      status: "valid" as const,
    });
    useStatusStore.getState().setItems(items);
  }, [state.status, debounced.pending, result, leftText, rightText, empty]);

  useShortcuts([
    { combo: "Alt+ArrowDown", description: "Next difference", run: () => view.current?.next() },
    { combo: "Alt+ArrowUp", description: "Previous difference", run: () => view.current?.previous() },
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

  async function copyPatch() {
    try {
      const patch = toUnifiedPatch(leftText, rightText, { left: leftLabel, right: rightLabel });
      await navigator.clipboard.writeText(patch);
      setMessage({ status: "valid", text: "Patch copied to clipboard" });
    } catch (error) {
      setMessage({ status: "error", text: `Could not copy patch: ${errorText(error)}` });
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
      <TextDiffToolbar
        options={options}
        onChange={updateOptions}
        wrapUnavailable={undefined}
        copyDisabled={!result || empty}
        onCopyPatch={() => void copyPatch()}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={empty} onClick={swap}>
          Swap sides
        </Button>
        <Button variant="secondary" size="sm" disabled={empty} onClick={() => clear()}>
          Clear all
        </Button>
        {result && !empty ? (
          <div className="ml-auto">
            <DiffSummary
              counts={result.counts}
              approximate={result.lineDiffApproximate}
              position={position}
              onPrevious={() => view.current?.previous()}
              onNext={() => view.current?.next()}
            />
          </div>
        ) : null}
      </div>

      {message ? (
        <Notice status={message.status} message={message.text} onDismiss={() => setMessage(null)} />
      ) : null}
      {state.status === "unavailable" ? (
        <div role="alert">
          <StatusBadge status="error" label={state.reason} />
        </div>
      ) : null}

      <div className="flex gap-10">
        {SIDES.map((side) => {
          const label = side === "left" ? leftLabel : rightLabel;
          const text = side === "left" ? leftText : rightText;
          return (
            <div key={side} className="flex min-w-0 flex-1 items-center gap-2">
              <span className="truncate text-sm font-bold text-ink">{label}</span>
              <span className="whitespace-nowrap text-xs text-ink-muted">
                {lineCount(text)} lines · {formatSize(byteLength(text))}
              </span>
              <span className="ml-auto flex gap-2">
                <Button variant="secondary" size="sm" aria-label={`Open file into ${label}`} onClick={() => void openSideFile(side)}>
                  Open file…
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Clear ${label}`} disabled={text === ""} onClick={() => clear(side)}>
                  Clear
                </Button>
              </span>
            </div>
          );
        })}
      </div>

      <MergeView
        ref={view}
        historyKey="diff-checker"
        left={leftText}
        right={rightText}
        onLeftChange={(text) => setSideText("left", text)}
        onRightChange={(text) => setSideText("right", text)}
        leftLabel={leftLabel}
        rightLabel={rightLabel}
        options={options}
        onPosition={setPosition}
      />
    </div>
  );
}
