import { beforeEach, describe, expect, it } from "vitest";
import type { DocumentRepository } from "@/lib/storage/documents";
import {
  createMemoryDocumentRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import { SIZE_LIMITS } from "@/tools/json-editor/logic/content";
import { startPersistence, type Persistence } from "@/tools/json-editor/store/persistence";
import { createWorkspaceOps, type WorkspaceOps } from "@/tools/json-editor/workspace-ops";

interface Harness extends Persistence {
  repository: DocumentRepository;
  ops: WorkspaceOps;
  failUpdatesFor: Set<string>;
}

async function setup(): Promise<Harness> {
  const base = createMemoryDocumentRepository();
  const failUpdatesFor = new Set<string>();
  const repository: DocumentRepository = {
    ...base,
    update(id, patch) {
      if (failUpdatesFor.has(id)) return Promise.reject(new Error("disk full"));
      return base.update(id, patch);
    },
  };
  const persistence = await startPersistence({
    documents: repository,
    workspaceState: createMemoryWorkspaceStateRepository(),
    delayMs: 60_000,
  });
  const ops = createWorkspaceOps({ ...persistence, repository });
  return { ...persistence, repository, ops, failUpdatesFor };
}

let h: Harness;
beforeEach(async () => {
  h = await setup();
});

const layout = () => h.tabsStore.getState().layout;
const docs = () => h.documentsStore.getState().documents;
const firstTab = () => layout().tabs[0]!;

describe("newTab", () => {
  it("opens a numbered scratch document in an active new tab", async () => {
    const tabId = await h.ops.newTab();
    expect(layout().tabs).toHaveLength(2);
    expect(layout().activeTabId).toBe(tabId);
    const doc = docs()[layout().tabs[1]!.left.documentId];
    expect(doc?.name).toBe("Untitled 2");
  });
});

describe("closeTab", () => {
  it("unloads the tab's documents, keeps them in the library, and closes the tab", async () => {
    const second = await h.ops.newTab();
    const documentId = layout().tabs[1]!.left.documentId;
    await h.documentsStore.getState().setText(documentId, "[1]");
    expect(await h.ops.closeTab(second)).toEqual({ ok: true });
    expect(layout().tabs).toHaveLength(1);
    expect(docs()[documentId]).toBeUndefined();
    expect((await h.repository.get(documentId))?.content).toBe("[1]");
  });

  it("closes the last tab without opening a new one and removes empty scratch docs", async () => {
    const only = firstTab();
    const docId = only.left.documentId;
    await h.ops.closeTab(only.id);
    expect(layout().tabs).toHaveLength(0);
    expect(layout().activeTabId).toBeNull();
    expect(docs()[docId]).toBeUndefined();
    expect(await h.repository.get(docId)).toBeNull();
  });

  it("keeps the tab and its document when saving fails", async () => {
    const second = await h.ops.newTab();
    const documentId = layout().tabs[1]!.left.documentId;
    await h.documentsStore.getState().setText(documentId, "[1]");
    h.failUpdatesFor.add(documentId);
    const result = await h.ops.closeTab(second);
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("Untitled 2"),
    });
    expect(layout().tabs).toHaveLength(2);
    expect(docs()[documentId]?.text).toBe("[1]");
  });

  it("restores documents it already unloaded when a later one fails", async () => {
    const tabId = await h.ops.newTab();
    await h.ops.addRightPanel(tabId);
    const tab = layout().tabs[1]!;
    const leftId = tab.left.documentId;
    const rightId = tab.right!.documentId;
    await h.documentsStore.getState().setText(leftId, "[1]");
    await h.documentsStore.getState().setText(rightId, "[2]");
    h.failUpdatesFor.add(rightId);
    const result = await h.ops.closeTab(tabId);
    expect(result.ok).toBe(false);
    expect(docs()[leftId]?.text).toBe("[1]");
    expect(docs()[rightId]?.text).toBe("[2]");
    expect(layout().tabs).toHaveLength(2);
  });

  it("does not unload a document another tab still shows", async () => {
    const second = await h.ops.newTab();
    const sharedId = firstTab().left.documentId;
    await h.ops.showDocument({ tabId: second, side: "left" }, sharedId);
    await h.ops.closeTab(second);
    expect(docs()[sharedId]).toBeDefined();
  });
});

describe("what closing would discard", () => {
  it("lists documents too large to store", async () => {
    const id = firstTab().left.documentId;
    await h.documentsStore.getState().setText(id, "1".repeat(SIZE_LIMITS.autosaveBytes + 1));
    expect(h.ops.atRiskDocuments([id]).map((doc) => doc.id)).toEqual([id]);
    expect(h.ops.atRiskDocuments(["unknown"])).toEqual([]);
  });

  it("names the documents only a tab or panel shows", async () => {
    const tabId = await h.ops.newTab();
    await h.ops.addRightPanel(tabId);
    const tab = layout().tabs[1]!;
    expect(h.ops.exclusiveToTab(tabId)).toEqual([tab.left.documentId, tab.right!.documentId]);
    expect(h.ops.exclusiveToPanel({ tabId, side: "right" })).toEqual([tab.right!.documentId]);
    await h.ops.showDocument({ tabId, side: "right" }, firstTab().left.documentId);
    expect(h.ops.exclusiveToPanel({ tabId, side: "right" })).toEqual([]);
  });
});

describe("right panel", () => {
  it("adds a scratch document on the right and removes it again", async () => {
    const tabId = firstTab().id;
    await h.ops.addRightPanel(tabId);
    const rightId = firstTab().right!.documentId;
    expect(docs()[rightId]?.kind).toBe("scratch");
    expect(await h.ops.removeRightPanel(tabId)).toEqual({ ok: true });
    expect(firstTab().right).toBeNull();
    expect(docs()[rightId]).toBeUndefined();
  });

  it("keeps the panel when its document cannot be saved", async () => {
    const tabId = firstTab().id;
    await h.ops.addRightPanel(tabId);
    const rightId = firstTab().right!.documentId;
    await h.documentsStore.getState().setText(rightId, "[1]");
    h.failUpdatesFor.add(rightId);
    expect((await h.ops.removeRightPanel(tabId)).ok).toBe(false);
    expect(firstTab().right?.documentId).toBe(rightId);
  });
});

describe("showDocument", () => {
  it("loads a library document into a panel and unloads the old one", async () => {
    const stored = await h.repository.create({ name: "Stored", content: '{"a":1}', kind: "library" });
    const ref = { tabId: firstTab().id, side: "left" as const };
    const oldId = firstTab().left.documentId;
    await h.documentsStore.getState().setText(oldId, "[0]");
    expect(await h.ops.showDocument(ref, stored.id)).toEqual({ ok: true });
    expect(firstTab().left.documentId).toBe(stored.id);
    expect(docs()[stored.id]?.text).toBe('{"a":1}');
    expect(docs()[oldId]).toBeUndefined();
    expect(await h.repository.get(oldId)).not.toBeNull();
  });

  it("keeps showing the old document when it cannot be saved before closing", async () => {
    const stored = await h.repository.create({ name: "Stored", content: "[9]", kind: "library" });
    const oldId = firstTab().left.documentId;
    await h.documentsStore.getState().setText(oldId, "[0]");
    h.failUpdatesFor.add(oldId);
    const result = await h.ops.showDocument({ tabId: firstTab().id, side: "left" }, stored.id);
    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(/Could not close “Untitled 1”, so it stays open: disk full/),
    });
    expect(firstTab().left.documentId).toBe(oldId);
    expect(docs()[oldId]?.text).toBe("[0]");
    expect(docs()[stored.id]).toBeUndefined();
    expect(h.tabsStore.getState().layout.tabs).toHaveLength(1);
  });

  it("deletes an empty scratch document it replaces", async () => {
    const stored = await h.repository.create({ name: "Stored", kind: "library" });
    const oldId = firstTab().left.documentId;
    await h.ops.showDocument({ tabId: firstTab().id, side: "left" }, stored.id);
    expect(await h.repository.get(oldId)).toBeNull();
  });

  it("keeps the panel mode", async () => {
    const stored = await h.repository.create({ name: "Stored", kind: "library" });
    h.tabsStore.getState().setLayout({
      ...layout(),
      tabs: [{ ...firstTab(), left: { ...firstTab().left, mode: "tree" } }],
    });
    await h.ops.showDocument({ tabId: firstTab().id, side: "left" }, stored.id);
    expect(firstTab().left.mode).toBe("tree");
  });

  it("reports a document that no longer exists and changes nothing", async () => {
    const before = firstTab().left.documentId;
    const result = await h.ops.showDocument({ tabId: firstTab().id, side: "left" }, "gone");
    expect(result.ok).toBe(false);
    expect(firstTab().left.documentId).toBe(before);
  });

  it("does nothing when the panel already shows the document", async () => {
    const id = firstTab().left.documentId;
    expect(await h.ops.showDocument({ tabId: firstTab().id, side: "left" }, id)).toEqual({ ok: true });
    expect(docs()[id]).toBeDefined();
  });

  it("opens a document in a new tab", async () => {
    const stored = await h.repository.create({ name: "Stored", content: "[]", kind: "library" });
    expect(await h.ops.showDocumentInNewTab(stored.id)).toEqual({ ok: true });
    expect(layout().tabs).toHaveLength(2);
    expect(layout().activeTabId).toBe(layout().tabs[1]!.id);
    expect(layout().tabs[1]!.left.documentId).toBe(stored.id);
  });
});

describe("deleteDocument", () => {
  it("closes the tab showing the document and removes it from the library", async () => {
    const second = await h.ops.newTab();
    const id = layout().tabs[1]!.left.documentId;
    expect(await h.ops.deleteDocument(id)).toEqual({ ok: true });
    expect(layout().tabs.map((tab) => tab.id)).not.toContain(second);
    expect(docs()[id]).toBeUndefined();
    expect(await h.repository.get(id)).toBeNull();
  });

  it("leaves no tabs open when the only open document is deleted", async () => {
    const id = firstTab().left.documentId;
    await h.ops.deleteDocument(id);
    expect(layout().tabs).toHaveLength(0);
    expect(await h.repository.get(id)).toBeNull();
  });

  it("removes the right panel that shows it", async () => {
    await h.ops.addRightPanel(firstTab().id);
    const rightId = firstTab().right!.documentId;
    await h.ops.deleteDocument(rightId);
    expect(firstTab().right).toBeNull();
    expect(await h.repository.get(rightId)).toBeNull();
  });

  it("removes a document that is not open", async () => {
    const stored = await h.repository.create({ name: "Stored", kind: "library" });
    expect(await h.ops.deleteDocument(stored.id)).toEqual({ ok: true });
    expect(await h.repository.get(stored.id)).toBeNull();
  });

  it("keeps the document when it cannot be saved before closing", async () => {
    const second = await h.ops.newTab();
    const id = layout().tabs[1]!.left.documentId;
    await h.documentsStore.getState().setText(id, "[1]");
    h.failUpdatesFor.add(id);
    expect((await h.ops.deleteDocument(id)).ok).toBe(false);
    expect(await h.repository.get(id)).not.toBeNull();
    expect(layout().tabs.map((tab) => tab.id)).toContain(second);
  });
});

describe("renameDocument", () => {
  it("renames an open document in the library straight away", async () => {
    const id = firstTab().left.documentId;
    await h.ops.renameDocument(id, "  Orders  ");
    expect(docs()[id]).toMatchObject({ name: "Orders", kind: "library" });
    expect(await h.repository.get(id)).toMatchObject({ name: "Orders", kind: "library" });
  });

  it("renames a document that is not open; scratch becomes library", async () => {
    const stored = await h.repository.create({ kind: "scratch" });
    await h.ops.renameDocument(stored.id, "Kept");
    expect(await h.repository.get(stored.id)).toMatchObject({ name: "Kept", kind: "library" });
  });

  it("ignores a blank name", async () => {
    const id = firstTab().left.documentId;
    await h.ops.renameDocument(id, "   ");
    expect(docs()[id]?.name).toBe("Untitled 1");
  });
});
