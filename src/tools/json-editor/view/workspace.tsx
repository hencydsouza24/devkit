import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState, type ComponentType } from "react";
import { useStore } from "zustand";
import { useShortcuts } from "@/lib/shortcuts/use-shortcuts";
import { sha256Hex } from "@/tools/json-editor/logic/content";
import type { JsonEditorProps } from "@/tools/json-editor/editor/json-editor";
import type { OpenFileResult } from "@/tools/json-editor/file-actions";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import {
  setPanelMode,
  type PanelRef,
  type PanelSide,
} from "@/tools/json-editor/store/layout-edit";
import type { PanelMode } from "@/tools/json-editor/store/layout";
import type { OpResult } from "@/tools/json-editor/workspace-ops";
import { CompareStatus } from "@/tools/json-editor/view/compare-status";
import {
  checkOpenFilesOnDisk,
  reloadFromDisk,
  type DiskConflict,
} from "@/tools/json-editor/view/disk-watch";
import { LibrarySidebar } from "@/tools/json-editor/view/library-sidebar";
import { Notice } from "@/tools/json-editor/view/notice";
import { EditorPanel } from "@/tools/json-editor/view/panel";
import { ShortcutHelp } from "@/tools/json-editor/view/shortcut-help";
import { createWorkspaceBindings } from "@/tools/json-editor/view/shortcuts";
import { TextDiffInPlaceOf, type DiffStepHandle } from "@/tools/json-editor/view/text-diff-panel";
import { LIBRARY_QUERY_KEY, RECENT_FILES_QUERY_KEY } from "@/tools/json-editor/view/queries";
import { StatusReporter } from "@/tools/json-editor/view/status-reporter";
import { useCompareView } from "@/tools/json-editor/view/use-compare-view";
import { useFileDrop } from "@/tools/json-editor/view/use-file-drop";
import { useCompare } from "@/tools/json-editor/view/use-compare";
import { useTabItems } from "@/tools/json-editor/view/use-tab-items";
import { useWindowLifecycle } from "@/tools/json-editor/view/use-window-lifecycle";
import {
  WorkspaceDialogs,
  type PendingDialog,
} from "@/tools/json-editor/view/workspace-dialogs";
import { WorkspaceToolbar } from "@/tools/json-editor/view/workspace-toolbar";
import { Button } from "@/ui/button/button";
import { Panel as PanelFrame } from "@/ui/panel/panel";
import { TabStrip } from "@/ui/tab-strip/tab-strip";

export interface WorkspaceProps {
  runtime: WorkspaceRuntime;
  /** The editor engine. Injected so the engine loads only where it is used. */
  editor: ComponentType<JsonEditorProps>;
  /** How long a text change waits before compare recomputes. */
  compareDelayMs?: number;
}

const RECENT_LIMIT = 10;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function Workspace({ runtime, editor, compareDelayMs }: WorkspaceProps) {
  const { tabsStore, ops, fileActions, files } = runtime;
  const queryClient = useQueryClient();
  const layout = useStore(tabsStore, (state) => state.layout);
  const tabItems = useTabItems(runtime, layout);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusedSide, setFocusedSide] = useState<PanelSide>("left");
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDialog | null>(null);
  const [missingIds, setMissingIds] = useState<ReadonlySet<string>>(() => new Set());
  const stripRef = useRef<HTMLDivElement>(null);
  const textDiffNavRef = useRef<DiffStepHandle | null>(null);
  const acknowledgedHashesRef = useRef<Map<string, string>>(new Map());
  const conflictQueueRef = useRef<DiskConflict[]>([]);

  const { data: recentFiles = [] } = useQuery({
    queryKey: RECENT_FILES_QUERY_KEY,
    queryFn: () => runtime.recentFiles.list(RECENT_LIMIT),
    staleTime: 0,
  });

  const tab = layout.tabs.find((item) => item.id === layout.activeTabId);
  const side: PanelSide = focusedSide === "right" && tab?.right ? "right" : "left";
  const focused: PanelRef | null = tab ? { tabId: tab.id, side } : null;
  const { compareView, setCompareView, textDiffTab } = useCompareView(runtime, tab);
  const compare = useCompare(runtime, tab, compareDelayMs, textDiffTab !== null);
  const focusedDocumentId = tab ? (side === "right" ? tab.right?.documentId : tab.left.documentId) : null;

  function refreshLibrary() {
    void queryClient.invalidateQueries({ queryKey: LIBRARY_QUERY_KEY });
  }

  function refreshRecentFiles() {
    void queryClient.invalidateQueries({ queryKey: RECENT_FILES_QUERY_KEY });
  }

  const updateMissing = useCallback((documentId: string, missing: boolean) => {
    setMissingIds((prev) => {
      if (prev.has(documentId) === missing) return prev;
      const next = new Set(prev);
      if (missing) next.add(documentId);
      else next.delete(documentId);
      return next;
    });
  }, []);

  const showNextConflict = useCallback(() => {
    const next = conflictQueueRef.current.shift();
    if (!next) return;
    setPending({
      kind: "disk-conflict",
      open: true,
      name: next.name,
      proceed: () => {
        void reloadFromDisk(
          { documentsStore: runtime.documentsStore, files, onMissingChange: updateMissing },
          next.documentId,
          next.sourcePath,
        )
          .catch((error) => setNotice(message(error)))
          .finally(showNextConflict);
      },
      cancel: () => {
        acknowledgedHashesRef.current.set(next.documentId, next.diskHash);
        showNextConflict();
      },
    });
  }, [files, runtime.documentsStore, updateMissing]);

  const onFocusCheck = useCallback(async () => {
    await checkOpenFilesOnDisk({
      documentsStore: runtime.documentsStore,
      files,
      sha256: sha256Hex,
      acknowledgedHashes: acknowledgedHashesRef.current,
      onMissingChange: updateMissing,
      onConflict: (conflict) => {
        const queued = conflictQueueRef.current.some((c) => c.documentId === conflict.documentId);
        if (!queued) conflictQueueRef.current.push(conflict);
      },
      onError: (error) => console.error("devkit disk watch:", error),
    });
    setPending((current) => {
      if (current?.open) return current;
      const next = conflictQueueRef.current.shift();
      if (!next) return current;
      return {
        kind: "disk-conflict",
        open: true,
        name: next.name,
        proceed: () => {
          void reloadFromDisk(
            { documentsStore: runtime.documentsStore, files, onMissingChange: updateMissing },
            next.documentId,
            next.sourcePath,
          )
            .catch((error) => setNotice(message(error)))
            .finally(showNextConflict);
        },
        cancel: () => {
          acknowledgedHashesRef.current.set(next.documentId, next.diskHash);
          showNextConflict();
        },
      };
    });
  }, [files, runtime.documentsStore, showNextConflict, updateMissing]);

  useWindowLifecycle({
    runtime,
    onFocusCheck,
    onFlushError: (error) =>
      setNotice(`Could not save before closing: ${message(error)}`),
  });

  async function perform(task: () => Promise<OpResult | OpenFileResult | undefined>) {
    setNotice(null);
    try {
      const result = await task();
      if (result && !result.ok) setNotice(result.message);
    } catch (error) {
      setNotice(message(error));
    }
    refreshLibrary();
    refreshRecentFiles();
  }

  function confirmDiscard(documentIds: string[], proceed: () => void) {
    const risky = ops.atRiskDocuments(documentIds);
    if (risky.length === 0) proceed();
    else setPending({ kind: "discard", open: true, names: risky.map((doc) => doc.name), proceed });
  }

  function resolvePending(confirmed: boolean) {
    if (!pending) return;
    setPending({ ...pending, open: false });
    if (confirmed) pending.proceed();
    else pending.cancel?.();
  }

  function focusActiveTab() {
    if (document.activeElement && document.activeElement !== document.body) return;
    stripRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }

  async function closeTab(tabId: string) {
    await perform(() => ops.closeTab(tabId));
    focusActiveTab();
  }

  function openPath(path: string, ref: PanelRef) {
    confirmDiscard(ops.exclusiveToPanel(ref), () => {
      void perform(() => fileActions.openFileInPanel(ref, path));
    });
  }

  async function chooseFileToOpen(ref: PanelRef | null) {
    try {
      const path = await files.pickFileToOpen();
      if (path === null) return;
      if (ref) openPath(path, ref);
      else void perform(() => fileActions.openFileInNewTab(path));
    } catch (error) {
      setNotice(message(error));
    }
  }

  async function save(documentId: string, options: { as: boolean; overwrite?: boolean }) {
    setNotice(null);
    try {
      const result = await fileActions.saveDocument(documentId, options);
      if (result.status === "saved") {
        updateMissing(documentId, false);
        acknowledgedHashesRef.current.delete(documentId);
      } else if (result.status === "conflict") {
        const name = runtime.documentsStore.getState().documents[documentId]?.name ?? "This file";
        setPending({
          kind: "overwrite",
          open: true,
          name,
          proceed: () => void save(documentId, { as: false, overwrite: true }),
        });
      } else if (result.status === "error") {
        setNotice(result.message);
      }
    } catch (error) {
      setNotice(message(error));
    }
    refreshLibrary();
    refreshRecentFiles();
  }

  useFileDrop(
    files,
    (paths) => {
      const [first, ...rest] = paths;
      if (first === undefined || !focused) return;
      openPath(first, focused);
      for (const path of rest) void perform(() => fileActions.openFileInNewTab(path));
    },
    (error) => setNotice(`Dropping files onto the window is unavailable: ${message(error)}`),
  );

  function setMode(ref: PanelRef, mode: PanelMode) {
    tabsStore.getState().setLayout(setPanelMode(tabsStore.getState().layout, ref, mode));
  }

  function toggleSplit(on: boolean) {
    if (!tab) return;
    if (on) {
      void perform(async () => void (await ops.addRightPanel(tab.id)));
      return;
    }
    const ref: PanelRef = { tabId: tab.id, side: "right" };
    setFocusedSide("left");
    confirmDiscard(ops.exclusiveToPanel(ref), () => void perform(() => ops.removeRightPanel(tab.id)));
  }

  useShortcuts(
    createWorkspaceBindings({
      newTab: () => void perform(async () => void (await ops.newTab())),
      closeTab: () => {
        if (tab) confirmDiscard(ops.exclusiveToTab(tab.id), () => void closeTab(tab.id));
      },
      openFile: () => {
        void chooseFileToOpen(focused);
      },
      save: () => {
        if (focusedDocumentId) void save(focusedDocumentId, { as: false });
      },
      saveAs: () => {
        if (focusedDocumentId) void save(focusedDocumentId, { as: true });
      },
      toggleCompare: () => {
        if (tab) void perform(() => compare.setEnabled(!compare.enabled).then(() => undefined));
      },
      switchCompareView: () => {
        if (!tab) return;
        const nextView = compareView === "data" ? "text" : "data";
        if (!compare.enabled) void perform(() => compare.setEnabled(true).then(() => undefined));
        setCompareView(nextView);
      },
      nextDiff: () => {
        if (!compare.enabled) return;
        if (compareView === "text") textDiffNavRef.current?.next();
        else compare.next();
      },
      previousDiff: () => {
        if (!compare.enabled) return;
        if (compareView === "text") textDiffNavRef.current?.previous();
        else compare.previous();
      },
      focusLeft: () => {
        setFocusedSide("left");
        compare.handles.left.current?.focus();
      },
      focusRight: () => {
        if (!tab?.right) return;
        setFocusedSide("right");
        compare.handles.right.current?.focus();
      },
      switchMode: () => {
        if (!tab || !focused) return;
        const currentMode = side === "right" ? tab.right?.mode : tab.left.mode;
        if (currentMode) setMode(focused, currentMode === "text" ? "tree" : "text");
      },
    }),
  );

  function renderPanel(panelSide: PanelSide, documentId: string, mode: PanelMode, tabId: string) {
    const ref: PanelRef = { tabId, side: panelSide };
    return (
      <EditorPanel
        key={`${tabId}:${panelSide}:${documentId}`}
        runtime={runtime}
        side={panelSide}
        documentId={documentId}
        mode={mode}
        editor={editor}
        recentFiles={recentFiles}
        decorate={compare.decorate[panelSide]}
        decorationKey={compare.decorationKey}
        handleRef={compare.handles[panelSide]}
        onModeChange={(next) => setMode(ref, next)}
        onOpen={() => {
          setFocusedSide(panelSide);
          void chooseFileToOpen(ref);
        }}
        onOpenRecent={(path) => {
          setFocusedSide(panelSide);
          openPath(path, ref);
        }}
        onSave={(options) => void save(documentId, options)}
        onFocus={() => setFocusedSide(panelSide)}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StatusReporter
        runtime={runtime}
        documentId={focusedDocumentId ?? null}
        missingOnDisk={focusedDocumentId ? missingIds.has(focusedDocumentId) : false}
      />
      {tab ? (
        <div ref={stripRef}>
          <TabStrip
            tabs={tabItems}
            activeId={tab.id}
            onSelect={(id) => tabsStore.getState().activateTab(id)}
            onClose={(id) => confirmDiscard(ops.exclusiveToTab(id), () => void closeTab(id))}
            onNew={() => void perform(async () => void (await ops.newTab()))}
            onRename={(id, title) => {
              const renamed = layout.tabs.find((item) => item.id === id);
              if (renamed) void perform(async () => void (await ops.renameDocument(renamed.left.documentId, title)));
            }}
            onReorder={(from, to) => tabsStore.getState().moveTab(from, to)}
          />
        </div>
      ) : null}
      <WorkspaceToolbar
        libraryOpen={libraryOpen}
        onToggleLibrary={() => setLibraryOpen((open) => !open)}
        split={{ checked: tab?.right != null, disabled: !tab, onChange: toggleSplit }}
        compare={{
          checked: compare.enabled,
          disabled: !tab,
          onChange: (on) => void perform(() => compare.setEnabled(on).then(() => undefined)),
        }}
        shortcutsOpen={shortcutsOpen}
        onToggleShortcuts={() => setShortcutsOpen((open) => !open)}
      />
      {shortcutsOpen ? <ShortcutHelp /> : null}
      <CompareStatus
        compare={compare}
        view={compareView}
        onViewChange={setCompareView}
      />
      {notice ? <Notice status="error" message={notice} onDismiss={() => setNotice(null)} /> : null}
      <div className="flex min-h-0 flex-1 gap-5 p-5">
        {libraryOpen ? (
          <aside aria-label="Library" className="flex w-72 shrink-0 flex-col overflow-auto">
            <LibrarySidebar
              library={runtime.library}
              onOpen={(id) => {
                if (!focused) return;
                confirmDiscard(ops.exclusiveToPanel(focused), () => {
                  void perform(() => ops.showDocument(focused, id));
                });
              }}
              onRename={async (id, name) => {
                try {
                  await ops.renameDocument(id, name);
                } catch (error) {
                  setNotice(message(error));
                }
              }}
              onDelete={async (id) => {
                try {
                  const result = await ops.deleteDocument(id);
                  if (!result.ok) setNotice(result.message);
                } catch (error) {
                  setNotice(message(error));
                }
              }}
            />
          </aside>
        ) : null}
        {tab ? (
          <div
            role="tabpanel"
            aria-label={tabItems.find((item) => item.id === tab.id)?.title}
            className="flex min-h-0 min-w-0 flex-1 gap-5"
          >
            <TextDiffInPlaceOf runtime={runtime} tab={textDiffTab} delayMs={compareDelayMs} navRef={textDiffNavRef}>
              {renderPanel("left", tab.left.documentId, tab.left.mode, tab.id)}
              {tab.right ? renderPanel("right", tab.right.documentId, tab.right.mode, tab.id) : null}
            </TextDiffInPlaceOf>
          </div>
        ) : (
          <PanelFrame title="JSON Editor" className="min-w-0 flex-1">
            <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <p className="text-sm text-ink-muted">No tabs open.</p>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={() => void perform(async () => void (await ops.newTab()))}>
                  New tab
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void chooseFileToOpen(null)}>
                  Open file…
                </Button>
              </div>
            </div>
          </PanelFrame>
        )}
      </div>
      <WorkspaceDialogs pending={pending} onResolve={resolvePending} />
    </div>
  );
}
