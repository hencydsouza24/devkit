import { useState, type ReactNode } from "react";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { TextDiffTab } from "@/tools/json-editor/view/use-compare-view";
import { toUnifiedPatch } from "@/tools/json-editor/logic/text-diff";
import { Notice } from "@/tools/json-editor/view/notice";
import { MAX_WRAP_ROWS } from "@/tools/json-editor/view/text-diff-controller";
import { TextDiffToolbar } from "@/tools/json-editor/view/text-diff-toolbar";
import { useTextDiff } from "@/tools/json-editor/view/use-text-diff";
import { DiffSummary } from "@/ui/diff-summary/diff-summary";
import { StatusBadge, type Status } from "@/ui/status-badge/status-badge";
import { TextDiffView } from "@/ui/text-diff-view/text-diff-view";

export interface TextDiffPanelProps {
  runtime: WorkspaceRuntime;
  tab: TextDiffTab;
  /** How long a text change waits before the diff recomputes. */
  delayMs?: number;
}

interface Message {
  status: Status;
  text: string;
}

const PENDING_REASON = "Comparing: merging is available once the diff is up to date";

/** Working states and approximations, as text plus the dashed "working" shape. */
function Notes({ notes }: { notes: (string | null)[] }) {
  return notes.map((note) =>
    note === null ? null : (
      <div key={note} role="status">
        <StatusBadge status="pending" label={note} />
      </div>
    ),
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The text compare view: one full-width diff of both documents, in place of the two editors. */
export function TextDiffPanel({ runtime, tab, delayMs }: TextDiffPanelProps) {
  const diff = useTextDiff(runtime, tab, delayMs);
  const [message, setMessage] = useState<Message | null>(null);
  const { options, state, pending } = diff;
  const ready = state.status === "ready" ? state : null;
  const wrapUnavailable =
    ready && !diff.wrapAllowed
      ? `Wrap needs ${MAX_WRAP_ROWS.toLocaleString("en-US")} rows or fewer`
      : undefined;

  async function merge(hunkId: number, direction: "toLeft" | "toRight") {
    const failure = await diff.merge(hunkId, direction);
    setMessage(failure ? { status: "error", text: failure } : null);
  }

  async function copyPatch() {
    const documents = runtime.documentsStore.getState().documents;
    const left = documents[tab.left.documentId];
    const right = documents[tab.right.documentId];
    try {
      const patch = toUnifiedPatch(left?.text ?? "", right?.text ?? "", {
        left: left?.name ?? "left",
        right: right?.name ?? "right",
      });
      await navigator.clipboard.writeText(patch);
      setMessage({ status: "valid", text: "Patch copied to the clipboard" });
    } catch (error) {
      setMessage({ status: "error", text: `Could not copy the patch: ${errorText(error)}` });
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <TextDiffToolbar
        options={options}
        onChange={runtime.compareOptions.getState().update}
        wrapUnavailable={wrapUnavailable}
        copyDisabled={!ready}
        onCopyPatch={() => void copyPatch()}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {ready ? (
          <DiffSummary
            counts={ready.result.counts}
            approximate={false}
            position={diff.position}
            onPrevious={diff.previous}
            onNext={diff.next}
          />
        ) : null}
        {state.status === "unavailable" ? <Notes notes={[`Text compare unavailable: ${state.reason}`]} /> : null}
        <Notes
          notes={[
            pending ? "Comparing…" : null,
            ready?.result.lineDiffApproximate ? "Large change: shown as one block; counts are approximate" : null,
            ready?.result.inlineApproximate ? "Very long lines: whole-line highlighting" : null,
          ]}
        />
      </div>
      {message ? <Notice status={message.status} message={message.text} onDismiss={() => setMessage(null)} /> : null}
      {ready ? (
        <TextDiffView
          rows={diff.rows}
          layout={options.layout}
          wrap={options.wrap && diff.wrapAllowed}
          activeHunkId={diff.activeHunkId}
          mergeDisabledReason={pending ? PENDING_REASON : undefined}
          onMerge={(hunkId, direction) => void merge(hunkId, direction)}
          onExpandCollapsed={diff.expand}
          ariaLabel="Text differences"
        />
      ) : null}
    </div>
  );
}

/** The text diff when there is a tab to show it for, otherwise the editors it replaces. */
export function TextDiffInPlaceOf({
  tab,
  children,
  ...props
}: Omit<TextDiffPanelProps, "tab"> & { tab: TextDiffTab | null; children: ReactNode }) {
  return tab ? <TextDiffPanel tab={tab} {...props} /> : children;
}
