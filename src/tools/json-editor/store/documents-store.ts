import { createStore, type StoreApi } from "zustand/vanilla";
import type {
  DocKind,
  DocumentRecord,
  DocumentRepository,
} from "@/lib/storage/documents";
import {
  byteLength,
  checkSize,
  sha256Hex,
} from "@/tools/json-editor/logic/content";
import type { Autosaver } from "@/tools/json-editor/store/autosaver";

export interface LiveDocument {
  id: string;
  name: string;
  text: string;
  kind: DocKind;
  sourcePath: string | null;
  baseHash: string | null;
  dirty: boolean;
  tooLargeToStore: boolean;
}

export interface CloseResult {
  stored: boolean;
}

export interface DocumentsState {
  documents: Record<string, LiveDocument>;
  openScratch(): Promise<LiveDocument>;
  openFromRecord(record: DocumentRecord): Promise<void>;
  /** Resolves once `dirty` reflects this text, or a later edit has superseded it. */
  setText(id: string, text: string): Promise<void>;
  rename(id: string, name: string): void;
  markSaved(
    id: string,
    saved: { sourcePath: string; baseHash: string },
  ): Promise<void>;
  /**
   * Saves this document, then unloads it (it stays in the library). If the save
   * fails the document stays loaded and the error is rethrown. `stored: false`
   * means the text was too large to store and is now gone from memory too.
   */
  close(id: string): Promise<CloseResult>;
}

export type DocumentsStore = StoreApi<DocumentsState>;

export interface DocumentsStoreDeps {
  repository: DocumentRepository;
  autosaver: Pick<Autosaver, "schedule" | "flush" | "cancel" | "pending">;
  hash?: (text: string) => Promise<string>;
}

function isTooLarge(text: string): boolean {
  return !checkSize(byteLength(text), "autosave").allowed;
}

function fromRecord(record: DocumentRecord): LiveDocument {
  return {
    id: record.id,
    name: record.name,
    text: record.content,
    kind: record.kind,
    sourcePath: record.sourcePath,
    baseHash: record.baseHash,
    dirty: false,
    tooLargeToStore: isTooLarge(record.content),
  };
}

export function createDocumentsStore(deps: DocumentsStoreDeps): DocumentsStore {
  const { repository, autosaver } = deps;
  const hash = deps.hash ?? sha256Hex;
  const edits = new Map<string, number>();
  let creating: Promise<unknown> = Promise.resolve();

  return createStore<DocumentsState>()((set, get) => {
    function patch(id: string, changes: Partial<LiveDocument>): void {
      set((state) => {
        const current = state.documents[id];
        if (!current) return state;
        return { documents: { ...state.documents, [id]: { ...current, ...changes } } };
      });
    }

    async function settleDirty(id: string): Promise<void> {
      const edit = (edits.get(id) ?? 0) + 1;
      edits.set(id, edit);
      const current = get().documents[id];
      if (!current) return;
      if (current.kind !== "file") {
        patch(id, { dirty: false });
        return;
      }
      const textHash = await hash(current.text);
      if (edits.get(id) !== edit) return;
      patch(id, { dirty: textHash !== get().documents[id]?.baseHash });
    }

    // An edit made while the flush ran leaves the id pending again; save that too.
    async function flushUntilQuiet(id: string): Promise<void> {
      await autosaver.flush(id);
      if (autosaver.pending().includes(id)) await flushUntilQuiet(id);
    }

    function scheduleSave(id: string): void {
      if (!get().documents[id]?.tooLargeToStore) autosaver.schedule(id);
    }

    return {
      documents: {},

      openScratch() {
        // Name allocation (read) and insert (write) must not interleave across calls.
        const created = creating.then(async () => {
          const record = await repository.create({ kind: "scratch" });
          const live = fromRecord(record);
          set((state) => ({ documents: { ...state.documents, [live.id]: live } }));
          return live;
        });
        creating = created.catch(() => undefined);
        return created;
      },

      async openFromRecord(record) {
        if (get().documents[record.id]) return;
        set((state) => ({
          documents: { ...state.documents, [record.id]: fromRecord(record) },
        }));
        await settleDirty(record.id);
      },

      async setText(id, text) {
        if (!get().documents[id]) return;
        patch(id, { text, tooLargeToStore: isTooLarge(text) });
        scheduleSave(id);
        await settleDirty(id);
      },

      rename(id, name) {
        const trimmed = name.trim();
        const current = get().documents[id];
        if (!current || trimmed === "") return;
        patch(id, {
          name: trimmed,
          kind: current.kind === "scratch" ? "library" : current.kind,
        });
        scheduleSave(id);
      },

      async markSaved(id, saved) {
        if (!get().documents[id]) return;
        patch(id, { kind: "file", ...saved });
        scheduleSave(id);
        await settleDirty(id);
      },

      async close(id) {
        if (!get().documents[id]) return { stored: true };
        await flushUntilQuiet(id);
        const stored = !get().documents[id]?.tooLargeToStore;
        autosaver.cancel(id);
        edits.delete(id);
        set((state) => {
          const { [id]: _closed, ...rest } = state.documents;
          return { documents: rest };
        });
        return { stored };
      },
    };
  });
}

/**
 * Builds the autosaver's `save`: writes a live document back to the library.
 * A pending id with no open document is a bug (close cancels its id), so it rejects.
 */
export function createDocumentSaver(
  repository: DocumentRepository,
  read: (id: string) => LiveDocument | undefined,
): (id: string) => Promise<void> {
  return async (id) => {
    const current = read(id);
    if (!current) throw new Error(`Cannot save document ${id}: it is not open`);
    if (current.tooLargeToStore) return;
    await repository.update(id, {
      name: current.name,
      content: current.text,
      kind: current.kind,
      sourcePath: current.sourcePath,
      baseHash: current.baseHash,
    });
  };
}
