import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { TextDiffTab } from "@/tools/json-editor/view/use-compare-view";
import { toUnifiedPatch } from "@/lib/text-diff/text-diff";
import { Notice } from "@/ui/molecules/notice/notice";
import { TextDiffToolbar } from "@/ui/organisms/merge-view/text-diff-toolbar";
import { TextDiffStatus } from "@/tools/json-editor/view/text-diff-status";
import { useTextDiff } from "@/tools/json-editor/view/use-text-diff";
import type { Status } from "@/ui/atoms/status-badge/status-badge";
import { MergeView, type MergeViewHandle } from "@/ui/organisms/merge-view/merge-view";

export interface DiffStepHandle {
  next(): void;
  previous(): void;
}

export interface TextDiffPanelProps {
  runtime: WorkspaceRuntime;
  tab: TextDiffTab;
  /** How long a text change waits before the diff recomputes. */
  delayMs?: number;
  navRef?: RefObject<DiffStepHandle | null>;
}

interface Message {
  status: Status;
  text: string;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The text compare view: both documents side by side, editable, in place of the two editors. */
export function TextDiffPanel({ runtime, tab, delayMs, navRef }: TextDiffPanelProps) {
  const diff = useTextDiff(runtime, tab, delayMs);
  const [message, setMessage] = useState<Message | null>(null);
  const { options, state } = diff;
  const view = useRef<MergeViewHandle>(null);
  const ready = state.status === "ready";

  useEffect(() => {
    if (!navRef) return;
    navRef.current = { next: () => view.current?.next(), previous: () => view.current?.previous() };
    return () => {
      navRef.current = null;
    };
  }, [navRef]);

  async function write(side: "left" | "right", text: string) {
    const failure = await diff.write(side, text);
    if (failure) setMessage({ status: "error", text: failure });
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
        wrapUnavailable={undefined}
        copyDisabled={!ready}
        onCopyPatch={() => void copyPatch()}
      />
      <TextDiffStatus
        diff={diff}
        position={diff.position}
        onPrevious={() => view.current?.previous()}
        onNext={() => view.current?.next()}
      />
      {message ? <Notice status={message.status} message={message.text} onDismiss={() => setMessage(null)} /> : null}
      {ready ? (
        <MergeView
          ref={view}
          historyKey={tab.id}
          left={diff.leftText}
          right={diff.rightText}
          onLeftChange={(text) => void write("left", text)}
          onRightChange={(text) => void write("right", text)}
          leftLabel="Left"
          rightLabel="Right"
          options={options}
          onPosition={diff.setPosition}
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
  return tab ? <TextDiffPanel key={tab.id} tab={tab} {...props} /> : children;
}
