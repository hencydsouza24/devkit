import type { DocumentRepository } from "@/lib/storage/documents";
import type { Autosaver } from "@/tools/json-editor/store/autosaver";
import type { DocumentsStore, LiveDocument } from "@/tools/json-editor/store/documents-store";
import {
  addRightPanel,
  isDocumentReferenced,
  panelDocumentId,
  removeRightPanel,
  setPanelDocument,
  tabDocumentIds,
  type PanelRef,
} from "@/tools/json-editor/store/layout-edit";
import type { TabsStore } from "@/tools/json-editor/store/tabs-store";

export type OpResult = { ok: true } | { ok: false; message: string };

export interface WorkspaceOpsDeps {
  documentsStore: DocumentsStore;
  tabsStore: TabsStore;
  repository: DocumentRepository;
  autosaver: Pick<Autosaver, "flush">;
}

export interface WorkspaceOps {
  /** Opens a numbered scratch document in a new active tab and returns the tab id. */
  newTab(): Promise<string>;
  /** Saves and unloads the tab's documents first; on failure the tab stays open. */
  closeTab(tabId: string): Promise<OpResult>;
  /** Documents that would be unloaded by closing this tab or hiding this panel. */
  exclusiveToTab(tabId: string): string[];
  exclusiveToPanel(ref: PanelRef): string[];
  /** Open documents whose text exists only in memory, so closing them discards it. */
  atRiskDocuments(ids: readonly string[]): LiveDocument[];
  addRightPanel(tabId: string): Promise<void>;
  removeRightPanel(tabId: string): Promise<OpResult>;
  showDocument(ref: PanelRef, documentId: string): Promise<OpResult>;
  showDocumentInNewTab(documentId: string): Promise<OpResult>;
  deleteDocument(documentId: string): Promise<OpResult>;
  renameDocument(documentId: string, name: string): Promise<void>;
}

type ReleaseResult = { ok: true } | { ok: false; name: string; reason: string };

function stays(failure: Extract<ReleaseResult, { ok: false }>): OpResult {
  return {
    ok: false,
    message: `Could not save “${failure.name}”, so it stays open: ${failure.reason}`,
  };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createWorkspaceOps(deps: WorkspaceOpsDeps): WorkspaceOps {
  const { documentsStore, tabsStore, repository, autosaver } = deps;
  const layout = () => tabsStore.getState().layout;
  const live = (id: string) => documentsStore.getState().documents[id];

  async function newTab(): Promise<string> {
    const scratch = await documentsStore.getState().openScratch();
    return tabsStore.getState().openTab(scratch.id);
  }

  async function restore(ids: readonly string[]): Promise<void> {
    await Promise.all(
      ids.map(async (id) => {
        const record = await repository.get(id).catch(() => null);
        if (record) await documentsStore.getState().openFromRecord(record);
      }),
    );
  }

  // Documents too large to store go last: their text is lost on close, so nothing
  // that can still fail should happen after them.
  async function release(ids: readonly string[]): Promise<ReleaseResult> {
    const ordered = [...ids].sort(
      (a, b) => Number(live(a)?.tooLargeToStore) - Number(live(b)?.tooLargeToStore),
    );
    const closed: string[] = [];
    for (const id of ordered) {
      const name = live(id)?.name ?? "document";
      try {
        await documentsStore.getState().close(id);
        closed.push(id);
      } catch (error) {
        await restore(closed);
        return { ok: false, name, reason: reason(error) };
      }
    }
    return { ok: true };
  }

  function exclusiveToTab(tabId: string): string[] {
    return tabDocumentIds(layout(), tabId).filter(
      (id) => !isDocumentReferenced(layout(), id, { tabId }),
    );
  }

  function exclusiveToPanel(ref: PanelRef): string[] {
    const id = panelDocumentId(layout(), ref);
    return id !== null && !isDocumentReferenced(layout(), id, ref) ? [id] : [];
  }

  async function closeTab(tabId: string): Promise<OpResult> {
    if (!layout().tabs.some((tab) => tab.id === tabId)) return { ok: true };
    const exclusive = exclusiveToTab(tabId);
    const emptyScratches = exclusive.filter(
      (id) => live(id)?.kind === "scratch" && live(id)?.text === "",
    );
    const released = await release(exclusive);
    if (!released.ok) return stays(released);
    tabsStore.getState().closeTab(tabId);
    await Promise.all(emptyScratches.map((id) => repository.remove(id).catch(() => undefined)));
    return { ok: true };
  }

  async function showDocument(ref: PanelRef, documentId: string): Promise<OpResult> {
    const previous = panelDocumentId(layout(), ref);
    if (previous === documentId) return { ok: true };
    const wasLive = live(documentId) !== undefined;
    if (!wasLive) {
      const record = await repository.get(documentId);
      if (!record) return { ok: false, message: "That document no longer exists" };
      await documentsStore.getState().openFromRecord(record);
    }
    tabsStore.getState().setLayout(setPanelDocument(layout(), ref, documentId));
    if (previous === null || isDocumentReferenced(layout(), previous)) return { ok: true };
    const emptyScratch = live(previous)?.kind === "scratch" && live(previous)?.text === "";
    const released = await release([previous]);
    if (!released.ok) {
      // Keep showing the document that could not be closed, so its text is never orphaned.
      tabsStore.getState().setLayout(setPanelDocument(layout(), ref, previous));
      if (!wasLive && !isDocumentReferenced(layout(), documentId)) {
        await documentsStore.getState().close(documentId).catch(() => undefined);
      }
      return {
        ok: false,
        message: `Could not close “${released.name}”, so it stays open: ${released.reason}`,
      };
    }
    if (emptyScratch) await repository.remove(previous);
    return { ok: true };
  }

  async function removeTabsShowing(documentId: string): Promise<OpResult> {
    for (const tab of [...layout().tabs]) {
      const result =
        tab.left.documentId === documentId
          ? await closeTab(tab.id)
          : tab.right?.documentId === documentId
            ? await removePanel(tab.id)
            : { ok: true as const };
      if (!result.ok) return result;
    }
    return { ok: true };
  }

  async function removePanel(tabId: string): Promise<OpResult> {
    const released = await release(exclusiveToPanel({ tabId, side: "right" }));
    if (!released.ok) return stays(released);
    tabsStore.getState().setLayout(removeRightPanel(layout(), tabId));
    return { ok: true };
  }

  return {
    newTab,
    closeTab,
    exclusiveToTab,
    exclusiveToPanel,
    atRiskDocuments: (ids) =>
      ids.map(live).filter((doc): doc is LiveDocument => doc?.tooLargeToStore === true),
    async addRightPanel(tabId) {
      const scratch = await documentsStore.getState().openScratch();
      tabsStore.getState().setLayout(addRightPanel(layout(), tabId, scratch.id));
    },
    removeRightPanel: removePanel,
    showDocument,
    async showDocumentInNewTab(documentId) {
      if (!live(documentId)) {
        const record = await repository.get(documentId);
        if (!record) return { ok: false, message: "That document no longer exists" };
        await documentsStore.getState().openFromRecord(record);
      }
      tabsStore.getState().openTab(documentId);
      return { ok: true };
    },
    async deleteDocument(documentId) {
      const removed = await removeTabsShowing(documentId);
      if (!removed.ok) return removed;
      if (live(documentId)) {
        const released = await release([documentId]);
        if (!released.ok) return stays(released);
      }
      await repository.remove(documentId);
      return { ok: true };
    },
    async renameDocument(documentId, name) {
      const trimmed = name.trim();
      if (trimmed === "") return;
      if (live(documentId)) {
        documentsStore.getState().rename(documentId, trimmed);
        await autosaver.flush(documentId);
        return;
      }
      const record = await repository.get(documentId);
      if (!record) return;
      await repository.update(documentId, {
        name: trimmed,
        kind: record.kind === "scratch" ? "library" : record.kind,
      });
    },
  };
}
