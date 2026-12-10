import type { DocumentRepository } from "@/lib/storage/documents";
import type { WorkspaceStateRepository } from "@/lib/storage/workspace-state";
import { createAutosaver, type Autosaver } from "@/tools/json-editor/store/autosaver";
import {
  createDocumentSaver,
  createDocumentsStore,
  type DocumentsStore,
} from "@/tools/json-editor/store/documents-store";
import {
  LAYOUT_KEY,
  layoutDocumentIds,
  parseLayout,
  serializeLayout,
} from "@/tools/json-editor/store/layout";
import { createTabsStore, type TabsStore } from "@/tools/json-editor/store/tabs-store";

export interface PersistenceDeps {
  documents: DocumentRepository;
  workspaceState: WorkspaceStateRepository;
  delayMs?: number;
  onError?: (id: string, error: unknown) => void;
  onSaved?: (id: string) => void;
}

export interface Persistence {
  documentsStore: DocumentsStore;
  tabsStore: TabsStore;
  /** Flush this on tab close, blur, and window close-requested. It also covers the layout. */
  autosaver: Autosaver;
}

/**
 * Restores the saved layout and its documents, guarantees at least one tab,
 * then wires edits and layout changes to a debounced autosaver. The layout is
 * saved through the same autosaver under `LAYOUT_KEY`, so one flush covers both.
 */
export async function startPersistence(deps: PersistenceDeps): Promise<Persistence> {
  const { documents, workspaceState } = deps;
  let documentsStore: DocumentsStore | undefined;

  const saveDocument = createDocumentSaver(documents, (id) =>
    documentsStore?.getState().documents[id],
  );
  const tabsStore = createTabsStore();
  const autosaver = createAutosaver({
    delayMs: deps.delayMs,
    onError: deps.onError,
    onSaved: deps.onSaved,
    save: (id) =>
      id === LAYOUT_KEY
        ? workspaceState.set(LAYOUT_KEY, serializeLayout(tabsStore.getState().layout))
        : saveDocument(id),
  });
  const store = createDocumentsStore({ repository: documents, autosaver });
  documentsStore = store;

  const raw = await workspaceState.get(LAYOUT_KEY);
  const records = await Promise.all(layoutDocumentIds(raw).map((id) => documents.get(id)));
  const found = records.filter((record) => record !== null);
  const layout = parseLayout(raw, new Set(found.map((record) => record.id)));
  const shown = new Set(layout.tabs.flatMap((tab) => [tab.left, tab.right]).map((panel) => panel?.documentId));
  await Promise.all(
    found
      .filter((record) => shown.has(record.id))
      .map((record) => store.getState().openFromRecord(record)),
  );
  tabsStore.getState().setLayout(layout);

  if (tabsStore.getState().layout.tabs.length === 0) {
    const scratch = await store.getState().openScratch();
    tabsStore.getState().openTab(scratch.id);
    autosaver.schedule(LAYOUT_KEY);
  }
  tabsStore.subscribe((state, previous) => {
    if (state.layout !== previous.layout) autosaver.schedule(LAYOUT_KEY);
  });

  return { documentsStore: store, tabsStore, autosaver };
}
