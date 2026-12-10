import { describe, expect, it } from "vitest";
import { createDocumentRepository } from "@/lib/storage/documents";
import { createTestDb } from "@/lib/storage/test-db";
import { createWorkspaceStateRepository } from "@/lib/storage/workspace-state";
import { sha256Hex } from "@/tools/json-editor/logic/content";
import { LAYOUT_KEY, serializeLayout } from "@/tools/json-editor/store/layout";
import { startPersistence } from "@/tools/json-editor/store/persistence";

async function setup() {
  const db = await createTestDb();
  const documents = createDocumentRepository(db);
  const workspaceState = createWorkspaceStateRepository(db);
  return { documents, workspaceState, start: () => startPersistence({ documents, workspaceState }) };
}

describe("startPersistence", () => {
  it("creates one scratch document and one tab on first launch", async () => {
    const { start, documents } = await setup();
    const { documentsStore, tabsStore } = await start();
    const live = Object.values(documentsStore.getState().documents);
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ name: "Untitled 1", kind: "scratch" });
    const { tabs, activeTabId } = tabsStore.getState().layout;
    expect(tabs).toHaveLength(1);
    expect(tabs[0]?.left.documentId).toBe(live[0]?.id);
    expect(activeTabId).toBe(tabs[0]?.id);
    expect(await documents.list()).toHaveLength(1);
  });

  it("restores the saved layout and its documents", async () => {
    const { start, documents, workspaceState } = await setup();
    const left = await documents.create({ name: "Left", content: '{"a":1}', kind: "library" });
    const right = await documents.create({ name: "Right", content: "[2]", kind: "library" });
    const other = await documents.create({ name: "Other", content: "[]", kind: "library" });
    await workspaceState.set(
      LAYOUT_KEY,
      serializeLayout({
        tabs: [
          {
            id: "t1",
            left: { documentId: left.id, mode: "tree" },
            right: { documentId: right.id, mode: "text" },
            compare: true,
          },
          { id: "t2", left: { documentId: other.id, mode: "text" }, right: null, compare: false },
        ],
        activeTabId: "t2",
      }),
    );
    const { documentsStore, tabsStore } = await start();
    expect(Object.keys(documentsStore.getState().documents).sort()).toEqual(
      [left.id, right.id, other.id].sort(),
    );
    expect(documentsStore.getState().documents[left.id]?.text).toBe('{"a":1}');
    const layout = tabsStore.getState().layout;
    expect(layout.activeTabId).toBe("t2");
    expect(layout.tabs[0]).toMatchObject({ compare: true, right: { documentId: right.id } });
    expect(await documents.list()).toHaveLength(3);
  });

  it("restores a file-backed draft as dirty", async () => {
    const { start, documents, workspaceState } = await setup();
    const file = await documents.create({
      name: "a.json",
      content: '{"edited":true}',
      kind: "file",
      sourcePath: "/tmp/a.json",
      baseHash: await sha256Hex('{"edited":false}'),
    });
    await workspaceState.set(
      LAYOUT_KEY,
      serializeLayout({
        tabs: [{ id: "t", left: { documentId: file.id, mode: "text" }, right: null, compare: false }],
        activeTabId: "t",
      }),
    );
    const { documentsStore } = await start();
    expect(documentsStore.getState().documents[file.id]).toMatchObject({
      dirty: true,
      sourcePath: "/tmp/a.json",
    });
  });

  it("drops layout entries whose document was deleted and falls back to a scratch tab", async () => {
    const { start, documents, workspaceState } = await setup();
    await workspaceState.set(
      LAYOUT_KEY,
      serializeLayout({
        tabs: [{ id: "t", left: { documentId: "deleted", mode: "text" }, right: null, compare: false }],
        activeTabId: "t",
      }),
    );
    const { documentsStore, tabsStore } = await start();
    expect(tabsStore.getState().layout.tabs).toHaveLength(1);
    expect(tabsStore.getState().layout.tabs[0]?.id).not.toBe("t");
    expect(Object.values(documentsStore.getState().documents)).toHaveLength(1);
    expect(await documents.list()).toHaveLength(1);
  });

  it("does not open documents that only an invalid tab referenced", async () => {
    const { start, documents, workspaceState } = await setup();
    const orphan = await documents.create({ name: "Orphan", content: "[]", kind: "library" });
    await workspaceState.set(
      LAYOUT_KEY,
      serializeLayout({
        tabs: [
          {
            id: "t",
            left: { documentId: "deleted", mode: "text" },
            right: { documentId: orphan.id, mode: "text" },
            compare: false,
          },
        ],
        activeTabId: "t",
      }),
    );
    const { documentsStore } = await start();
    expect(documentsStore.getState().documents[orphan.id]).toBeUndefined();
  });

  it("starts fresh from an unreadable stored layout", async () => {
    const { start, workspaceState } = await setup();
    await workspaceState.set(LAYOUT_KEY, "{{garbage");
    const { tabsStore } = await start();
    expect(tabsStore.getState().layout.tabs).toHaveLength(1);
  });

  it("flush writes edits and layout so a relaunch restores them", async () => {
    const { start, documents } = await setup();
    const first = await start();
    const id = first.tabsStore.getState().layout.tabs[0]?.left.documentId ?? "";
    await first.documentsStore.getState().setText(id, '{"typed":1}');
    first.documentsStore.getState().rename(id, "Notes");
    const second = first.tabsStore.getState().openTab(id, "tree");
    expect(first.autosaver.pending().sort()).toEqual([id, LAYOUT_KEY].sort());
    await first.autosaver.flush();
    expect(first.autosaver.pending()).toEqual([]);
    expect(await documents.get(id)).toMatchObject({
      content: '{"typed":1}',
      name: "Notes",
      kind: "library",
    });

    const relaunch = await start();
    expect(relaunch.documentsStore.getState().documents[id]).toMatchObject({
      text: '{"typed":1}',
      name: "Notes",
    });
    const layout = relaunch.tabsStore.getState().layout;
    expect(layout.tabs).toHaveLength(2);
    expect(layout.activeTabId).toBe(second);
    expect(layout.tabs[1]?.left.mode).toBe("tree");
  });

  it("does not store a too-large document, and still saves the layout", async () => {
    const { start, documents } = await setup();
    const app = await start();
    const id = app.tabsStore.getState().layout.tabs[0]?.left.documentId ?? "";
    await app.documentsStore.getState().setText(id, "x".repeat(10 * 1024 * 1024 + 1));
    app.tabsStore.getState().openTab(id);
    expect(app.autosaver.pending()).toEqual([LAYOUT_KEY]);
    await app.autosaver.flush();
    expect((await documents.get(id))?.content).toBe("");
  });

  it("reports a failed background save to onError", async () => {
    const { documents, workspaceState } = await setup();
    const failing = {
      ...documents,
      update: () => Promise.reject(new Error("db down")),
    };
    const errors: string[] = [];
    const app = await startPersistence({
      documents: failing,
      workspaceState,
      delayMs: 0,
      onError: (id, error) => errors.push(`${id}:${(error as Error).message}`),
    });
    const id = app.tabsStore.getState().layout.tabs[0]?.left.documentId ?? "";
    await app.documentsStore.getState().setText(id, "[1]");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(errors).toContain(`${id}:db down`);
    expect(app.autosaver.pending()).toContain(id);
  });
});
