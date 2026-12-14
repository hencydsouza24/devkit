import { useQueryClient } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStatusStore } from "@/app/shell/status-store";
import { takeCompareRequest } from "@/lib/compare-handoff";
import { loadFile, pickFileToOpen } from "@/lib/files/files";
import { useShortcuts } from "@/lib/shortcuts/use-shortcuts";
import type { CompareRepository, CompareViewKind } from "@/lib/storage/compares";
import { toUnifiedPatch } from "@/lib/text-diff/text-diff";
import { deriveTextDiffState } from "@/lib/text-diff/text-diff-controller";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { lineCount } from "@/tools/compare/logic/line-count";
import { normalizeJson } from "@/tools/compare/logic/normalize-json";
import { SAVED_QUERY_KEY } from "@/tools/compare/repository";
import {
  hasUnsavedWork,
  selectActiveTab,
  useCompareStore,
  type CompareTab,
  type DiffSide,
} from "@/tools/compare/store/compare-store";
import { SavedSidebar } from "@/tools/compare/view/saved-sidebar";
import { SideHeader } from "@/tools/compare/view/side-header";
import { Button } from "@/ui/atoms/button/button";
import { StatusBadge, type Status } from "@/ui/atoms/status-badge/status-badge";
import { ConfirmDialog } from "@/ui/molecules/confirm-dialog/confirm-dialog";
import { DiffSummary } from "@/ui/molecules/diff-summary/diff-summary";
import { Notice } from "@/ui/molecules/notice/notice";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import { MergeView, type MergeViewHandle } from "@/ui/organisms/merge-view/merge-view";
import { TextDiffToolbar } from "@/ui/organisms/merge-view/text-diff-toolbar";
import { TabStrip } from "@/ui/organisms/tab-strip/tab-strip";

export interface CompareWorkspaceProps {
  repository: CompareRepository;
  /** False when saves only last until the app quits. */
  persistent?: boolean;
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
const VIEWS: { value: CompareViewKind; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "json", label: "JSON" },
];
const ALL_FILES_FILTER = [{ name: "All files", extensions: ["*"] }];
const RECOMPUTE_DELAY_MS = 180;

function baseName(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What the editors show: the texts themselves, or both sides as normalized JSON. */
function compare(tab: CompareTab, leftText: string, rightText: string) {
  if (tab.view === "text") return { ok: true as const, leftText, rightText, duplicateKeys: [] };
  const left = normalizeJson(leftText);
  const right = normalizeJson(rightText);
  if (left.ok && right.ok) {
    const duplicateKeys = [...new Set([...left.duplicateKeys, ...right.duplicateKeys])];
    return { ok: true as const, leftText: left.text, rightText: right.text, duplicateKeys };
  }
  const problems = [
    [tab.leftLabel, left],
    [tab.rightLabel, right],
  ] as const;
  return {
    ok: false as const,
    problems: problems.flatMap(([label, side]) =>
      side.ok ? [] : [`${label} is not valid JSON (line ${side.line}, column ${side.column}): ${side.message}`],
    ),
  };
}

export function CompareWorkspace({
  repository,
  persistent = true,
  onPickFile,
  delayMs = RECOMPUTE_DELAY_MS,
}: CompareWorkspaceProps) {
  const tabs = useCompareStore((s) => s.tabs);
  const tab = useCompareStore(selectActiveTab);
  const options = useCompareStore((s) => s.options);
  const {
    select, newTab, openSaved, close, rename, reorder, setSideText, setSideFile, renameSide,
    setView, swap, clear, markSaved, forgetSaved, updateOptions,
  } = useCompareStore.getState();

  const queryClient = useQueryClient();
  const [message, setMessage] = useState<Message | null>(null);
  const [position, setPosition] = useState<{ index: number; total: number } | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);
  const view = useRef<MergeViewHandle>(null);

  useEffect(() => {
    const request = takeCompareRequest();
    if (request) useCompareStore.getState().openRequest(request);
  }, []);

  const { leftText, rightText, leftLabel, rightLabel } = tab;
  const texts = useMemo(() => ({ leftText, rightText }), [leftText, rightText]);
  const debounced = useDebouncedValue(texts, delayMs, `${tab.id}:${tab.view}`);
  const settled = debounced.value;
  const { ignoreWhitespace, ignoreCase, precision } = options;
  const shown = useMemo(
    () => compare(tab, settled.leftText, settled.rightText),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- texts come from `settled`
    [tab.id, tab.view, tab.leftLabel, tab.rightLabel, settled],
  );
  const state = useMemo(
    () =>
      shown.ok
        ? deriveTextDiffState({
            leftText: shown.leftText,
            rightText: shown.rightText,
            options: { ignoreWhitespace, ignoreCase, precision },
          })
        : null,
    [shown, ignoreWhitespace, ignoreCase, precision],
  );
  const result = state?.status === "ready" ? state.result : null;
  const empty = leftText === "" && rightText === "";
  const json = tab.view === "json";

  useEffect(() => {
    const items = [];
    if (!state) {
      items.push({ id: "diff-status", label: "Not valid JSON", status: "error" as const });
    } else if (state.status === "unavailable") {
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
  }, [state, debounced.pending, result, leftText, rightText, empty]);

  const refreshSaved = () => queryClient.invalidateQueries({ queryKey: SAVED_QUERY_KEY });

  /** Runs a change to the saved list, reporting failure where the user can see it. */
  async function store(what: string, change: () => Promise<void>) {
    setMessage(null);
    try {
      await change();
      await refreshSaved();
    } catch (error) {
      setMessage({ status: "error", text: `Could not ${what}: ${errorText(error)}` });
    }
  }

  function save() {
    const { saved: _saved, dirty: _dirty, ...content } = tab;
    void store("save", async () => {
      await repository.save(content);
      markSaved(content);
    });
  }

  useShortcuts([
    { combo: "Mod+S", description: "Save comparison", run: save },
    { combo: "Alt+ArrowDown", description: "Next difference", run: () => view.current?.next() },
    { combo: "Alt+ArrowUp", description: "Previous difference", run: () => view.current?.previous() },
  ]);

  function requestClose(id: string) {
    const closing = tabs.find((open) => open.id === id);
    if (closing && hasUnsavedWork(closing)) setClosingId(id);
    else close(id);
  }

  function renameTab(id: string, name: string) {
    rename(id, name);
    if (tabs.find((open) => open.id === id)?.saved) {
      void store("rename", () => repository.rename(id, name));
    }
  }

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
      if (!shown.ok) return;
      const patch = toUnifiedPatch(shown.leftText, shown.rightText, { left: leftLabel, right: rightLabel });
      await navigator.clipboard.writeText(patch);
      setMessage({ status: "valid", text: "Patch copied to clipboard" });
    } catch (error) {
      setMessage({ status: "error", text: `Could not copy patch: ${errorText(error)}` });
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabStrip
        tabs={tabs.map((open) => ({ id: open.id, title: open.name, dirty: hasUnsavedWork(open) }))}
        activeId={tab.id}
        onSelect={select}
        onClose={requestClose}
        onNew={newTab}
        onRename={renameTab}
        onReorder={reorder}
      />
      <div className="flex min-h-0 flex-1">
        {libraryOpen ? (
          <aside aria-label="Saved comparisons" className="flex w-60 shrink-0 flex-col overflow-auto border-r border-rule p-3">
            <SavedSidebar
              repository={repository}
              onOpen={(id) =>
                void store("open", async () => {
                  const saved = await repository.get(id);
                  if (saved) openSaved(saved);
                })
              }
              onRename={(id, name) =>
                void store("rename", async () => {
                  await repository.rename(id, name);
                  rename(id, name);
                })
              }
              onDelete={(id) =>
                void store("delete", async () => {
                  await repository.remove(id);
                  forgetSaved(id);
                })
              }
            />
          </aside>
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="sm" aria-pressed={libraryOpen} onClick={() => setLibraryOpen((open) => !open)}>
              Saved
            </Button>
            <SegmentedControl ariaLabel="Compare as" value={tab.view} options={VIEWS} onChange={setView} />
            <Button size="sm" disabled={!hasUnsavedWork(tab)} onClick={save}>
              Save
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
          <TextDiffToolbar
            options={options}
            onChange={updateOptions}
            wrapUnavailable={undefined}
            copyDisabled={!result || empty}
            onCopyPatch={() => void copyPatch()}
          >
            <Button variant="secondary" size="sm" disabled={empty} onClick={swap}>
              Swap sides
            </Button>
            <Button variant="ghost" size="sm" disabled={empty} onClick={() => clear()}>
              Clear all
            </Button>
          </TextDiffToolbar>

          {!persistent ? (
            <Notice status="error" message="The database is unavailable: saved comparisons last until you quit." />
          ) : null}
          {message ? (
            <Notice status={message.status} message={message.text} onDismiss={() => setMessage(null)} />
          ) : null}
          {state?.status === "unavailable" ? (
            <div role="alert">
              <StatusBadge status="error" label={state.reason} />
            </div>
          ) : null}
          {json && shown.ok && shown.duplicateKeys.length > 0 ? (
            <Notice status="error" message={`Duplicate keys, last value compared: ${shown.duplicateKeys.join(", ")}`} />
          ) : null}

          <div className="flex gap-10">
            {SIDES.map((side) => {
              const label = side === "left" ? leftLabel : rightLabel;
              return (
                <SideHeader
                  key={`${tab.id}:${side}`}
                  label={label}
                  text={side === "left" ? leftText : rightText}
                  onRename={(name) => renameSide(side, name)}
                  onOpenFile={() => void openSideFile(side)}
                  onClear={() => clear(side)}
                />
              );
            })}
          </div>

          {json && !shown.ok ? (
            <div role="alert" className="flex flex-col items-start gap-3">
              {shown.problems.map((problem) => (
                <StatusBadge key={problem} status="error" label={problem} />
              ))}
              <Button variant="secondary" size="sm" onClick={() => setView("text")}>
                Fix in Text view
              </Button>
            </div>
          ) : json && empty ? (
            <p className="text-sm text-ink-muted">
              Paste or open JSON in the Text view, then switch back here to compare the data.
            </p>
          ) : shown.ok ? (
            <>
              {json ? (
                <p className="text-xs text-ink-muted">Keys sorted and reformatted, read only. Edit in the Text view.</p>
              ) : null}
              <MergeView
                ref={view}
                historyKey={`compare:${tab.id}:${tab.view}`}
                readOnly={json}
                left={json ? shown.leftText : leftText}
                right={json ? shown.rightText : rightText}
                onLeftChange={(text) => setSideText("left", text)}
                onRightChange={(text) => setSideText("right", text)}
                leftLabel={leftLabel}
                rightLabel={rightLabel}
                options={options}
                onPosition={setPosition}
              />
            </>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        open={closingId !== null}
        title={`Close "${tabs.find((open) => open.id === closingId)?.name ?? ""}" without saving?`}
        description={
          tabs.find((open) => open.id === closingId)?.saved
            ? "Changes since the last save are lost."
            : "This comparison was never saved."
        }
        confirmLabel="Close"
        destructive
        onCancel={() => setClosingId(null)}
        onConfirm={() => {
          if (closingId !== null) close(closingId);
          setClosingId(null);
        }}
      />
    </div>
  );
}
