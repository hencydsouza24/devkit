import { useDeferredValue, useMemo, useState, type ComponentType, type Ref } from "react";
import { useStore } from "zustand";
import type { JsonEditorHandle, JsonEditorProps, JsonPath } from "@/tools/json-editor/editor/json-editor";
import { describeSave } from "@/lib/files/format-policy";
import {
  effectiveSaveStyle,
  type RepairProposal,
  type TextActionResult,
} from "@/tools/json-editor/actions";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { PanelMode } from "@/tools/json-editor/store/layout";
import type { PanelSide } from "@/tools/json-editor/store/layout-edit";
import { Notice } from "@/ui/molecules/notice/notice";
import { OpenButton } from "@/tools/json-editor/view/open-button";
import { Button } from "@/ui/atoms/button/button";
import { Panel as PanelFrame } from "@/ui/molecules/panel/panel";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import type { Status } from "@/ui/atoms/status-badge/status-badge";

export interface EditorPanelProps {
  runtime: WorkspaceRuntime;
  side: PanelSide;
  documentId: string;
  mode: PanelMode;
  editor: ComponentType<JsonEditorProps>;
  recentFiles: readonly string[];
  decorate?: (path: JsonPath) => string | undefined;
  decorationKey?: number;
  handleRef?: Ref<JsonEditorHandle>;
  onModeChange(mode: PanelMode): void;
  onOpen(): void;
  onOpenRecent(path: string): void;
  onSave(options: { as: boolean }): void;
  onFocus(): void;
}

interface Message {
  status: Status;
  text: string;
}

const MODE_OPTIONS: { value: PanelMode; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "tree", label: "Tree" },
];

const FORMAT_OPTIONS = [
  { value: "keep", label: "Keep" },
  { value: "formatted", label: "Formatted" },
  { value: "compact", label: "Compact" },
] as const;

export function EditorPanel({
  runtime,
  side,
  documentId,
  mode,
  editor: Editor,
  recentFiles,
  decorate,
  decorationKey,
  handleRef,
  onModeChange,
  onOpen,
  onOpenRecent,
  onSave,
  onFocus,
}: EditorPanelProps) {
  const doc = useStore(runtime.documentsStore, (state) => state.documents[documentId]);
  const saveFormat = useStore(runtime.settings, (state) => state.saveFormat);
  const knownStyle = useStore(runtime.fileActions.saveStyles, (state) => state.styles[documentId]);
  const deferredText = useDeferredValue(doc?.text ?? "");
  const kind = doc?.kind ?? "scratch";
  const saveDescription = useMemo(
    () => describeSave(saveFormat, effectiveSaveStyle(knownStyle, { kind, text: deferredText })),
    [saveFormat, knownStyle, kind, deferredText],
  );
  const [repair, setRepair] = useState<RepairProposal | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const { textActions, documentsStore, settings } = runtime;
  const name = side === "left" ? "Left" : "Right";

  if (!doc) {
    return (
      <PanelFrame title={`${name} panel`} className="min-w-0 flex-1">
        <p className="p-4 text-sm text-ink-muted">This document is not loaded.</p>
      </PanelFrame>
    );
  }

  async function transform(run: Promise<TextActionResult>) {
    const result = await run;
    setMessage(result.ok ? null : { status: "error", text: result.message });
  }

  function proposeRepair() {
    const outcome = textActions.repairPanel(documentId);
    if (outcome.kind === "proposal") {
      setMessage(null);
      setRepair(outcome);
    } else if (outcome.kind === "unchanged") {
      setMessage({ status: "valid", text: "Already valid JSON: nothing to repair" });
    } else {
      setMessage({ status: "error", text: `Cannot repair: ${outcome.message}` });
    }
  }

  function settleRepair(decision: "accept" | "revert") {
    if (!repair) return;
    void textActions.applyRepair(documentId, repair, decision);
    setRepair(null);
  }

  const busy = repair !== null;
  return (
    <div
      className="flex min-w-0 flex-1"
      onFocusCapture={onFocus}
      onPointerDownCapture={onFocus}
    >
      <PanelFrame title={doc.name} className="min-w-0 flex-1">
        <div className="flex h-full min-h-0 flex-col">
          <div
            role="toolbar"
            aria-label={`${name} panel actions`}
            className="flex flex-wrap items-center gap-2 border-b border-rule bg-panel px-3 py-2"
          >
            <SegmentedControl
              ariaLabel={`${name} editor mode`}
              value={mode}
              options={MODE_OPTIONS}
              onChange={onModeChange}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void transform(textActions.formatPanel(documentId))}
            >
              Format
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void transform(textActions.compactPanel(documentId))}
            >
              Compact
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={proposeRepair}>
              Repair
            </Button>
            <OpenButton
              recentFiles={recentFiles}
              disabled={busy}
              onOpen={onOpen}
              onOpenRecent={onOpenRecent}
            />
            <Button variant="primary" size="sm" disabled={busy} onClick={() => onSave({ as: false })}>
              Save
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => onSave({ as: true })}>
              Save as…
            </Button>
            <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
              Save format
              <SegmentedControl
                ariaLabel={`${name} save format`}
                value={saveFormat}
                options={[...FORMAT_OPTIONS]}
                onChange={(format) => settings.getState().setSaveFormat(format)}
              />
            </span>
            <p className="basis-full text-xs text-ink-muted">{saveDescription}</p>
          </div>
          {doc.tooLargeToStore ? (
            <Notice
              status="error"
              message="Too large to store in the library: kept in this session only"
            />
          ) : null}
          {repair ? (
            <Notice
              status="pending"
              message="Repaired version shown. Accept replaces your text; revert keeps it."
              actions={
                <>
                  <Button size="sm" onClick={() => settleRepair("accept")}>
                    Accept repair
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => settleRepair("revert")}>
                    Revert
                  </Button>
                </>
              }
            />
          ) : null}
          {message ? (
            <Notice status={message.status} message={message.text} onDismiss={() => setMessage(null)} />
          ) : null}
          <div className="min-h-0 flex-1">
            <Editor
              text={repair ? repair.repaired : doc.text}
              mode={mode}
              ariaLabel={`${name} JSON editor`}
              readOnly={busy}
              decorate={decorate}
              decorationKey={decorationKey}
              ref={handleRef}
              onModeChange={onModeChange}
              onTextChange={(text) => void documentsStore.getState().setText(documentId, text)}
            />
          </div>
        </div>
      </PanelFrame>
    </div>
  );
}
