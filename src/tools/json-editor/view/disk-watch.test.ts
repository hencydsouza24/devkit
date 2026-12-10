import { describe, expect, it, vi } from "vitest";
import { createMemoryDocumentRepository } from "@/tools/json-editor/memory-repositories";
import { createAutosaver } from "@/tools/json-editor/store/autosaver";
import { createDocumentsStore } from "@/tools/json-editor/store/documents-store";
import { checkOpenFilesOnDisk, reloadFromDisk, type DiskConflict } from "@/tools/json-editor/view/disk-watch";

async function fakeSha(text: string): Promise<string> {
  return `h:${text}`;
}

async function setupFileDoc(content: string, sourcePath = "/tmp/a.json") {
  const repo = createMemoryDocumentRepository();
  const baseHash = await fakeSha(content);
  const record = await repo.create({
    name: "a.json",
    kind: "file",
    content,
    sourcePath,
    baseHash,
  });
  let store!: ReturnType<typeof createDocumentsStore>;
  const autosaver = createAutosaver({
    save: async (id) => {
      const doc = store.getState().documents[id];
      if (doc) await repo.update(id, { content: doc.text });
    },
  });
  store = createDocumentsStore({ repository: repo, autosaver, hash: fakeSha });
  await store.getState().openFromRecord(record);
  return { store, record, baseHash };
}

describe("checkOpenFilesOnDisk", () => {
  it("silently reloads when disk changed and there is no local draft", async () => {
    const { store, record } = await setupFileDoc('{"a":1}');
    const missingCalls: [string, boolean][] = [];
    const conflicts: DiskConflict[] = [];

    await checkOpenFilesOnDisk({
      documentsStore: store,
      files: {
        fileHash: async () => "h:{\"a\":2}",
        loadFile: async (path) => ({ path, text: '{"a":2}', hash: "h:{\"a\":2}", hadBom: false }),
      },
      sha256: fakeSha,
      acknowledgedHashes: new Map(),
      onMissingChange: (id, m) => missingCalls.push([id, m]),
      onConflict: (c) => conflicts.push(c),
    });

    const doc = store.getState().documents[record.id]!;
    expect(doc.text).toBe('{"a":2}');
    expect(doc.baseHash).toBe('h:{"a":2}');
    expect(doc.dirty).toBe(false);
    expect(conflicts).toEqual([]);
    expect(missingCalls).toEqual([[record.id, false]]);
  });

  it("reports conflict when both disk and local draft changed", async () => {
    const { store, record } = await setupFileDoc('{"a":1}');
    await store.getState().setText(record.id, '{"a":99}');
    const conflicts: DiskConflict[] = [];

    await checkOpenFilesOnDisk({
      documentsStore: store,
      files: {
        fileHash: async () => "h:{\"a\":2}",
        loadFile: async () => {
          throw new Error("should not auto-load");
        },
      },
      sha256: fakeSha,
      acknowledgedHashes: new Map(),
      onMissingChange: vi.fn(),
      onConflict: (c) => conflicts.push(c),
    });

    expect(conflicts).toEqual([
      { documentId: record.id, name: "a.json", sourcePath: "/tmp/a.json", diskHash: 'h:{"a":2}' },
    ]);
    expect(store.getState().documents[record.id]?.text).toBe('{"a":99}');
  });

  it("skips conflict prompt for an acknowledged disk hash", async () => {
    const { store, record } = await setupFileDoc('{"a":1}');
    await store.getState().setText(record.id, '{"a":99}');
    const conflicts: DiskConflict[] = [];

    await checkOpenFilesOnDisk({
      documentsStore: store,
      files: {
        fileHash: async () => 'h:{"a":2}',
        loadFile: vi.fn(),
      },
      sha256: fakeSha,
      acknowledgedHashes: new Map([[record.id, 'h:{"a":2}']]),
      onMissingChange: vi.fn(),
      onConflict: (c) => conflicts.push(c),
    });

    expect(conflicts).toEqual([]);
  });

  it("marks document missing when fileHash returns null, and clears when it returns", async () => {
    const { store, record } = await setupFileDoc('{"a":1}');
    const missingCalls: [string, boolean][] = [];

    await checkOpenFilesOnDisk({
      documentsStore: store,
      files: { fileHash: async () => null, loadFile: vi.fn() },
      sha256: fakeSha,
      acknowledgedHashes: new Map(),
      onMissingChange: (id, m) => missingCalls.push([id, m]),
      onConflict: vi.fn(),
    });

    expect(missingCalls).toEqual([[record.id, true]]);

    await reloadFromDisk(
      {
        documentsStore: store,
        files: {
          fileHash: async () => 'h:{"a":3}',
          loadFile: async (path) => ({ path, text: '{"a":3}', hash: 'h:{"a":3}', hadBom: false }),
        },
        onMissingChange: (id, m) => missingCalls.push([id, m]),
      },
      record.id,
      "/tmp/a.json",
    );

    expect(missingCalls).toEqual([
      [record.id, true],
      [record.id, false],
    ]);
    expect(store.getState().documents[record.id]?.text).toBe('{"a":3}');
  });

  it("does not mark missing when fileHash throws an I/O error", async () => {
    const { store } = await setupFileDoc('{"a":1}');
    const onMissing = vi.fn();
    const onError = vi.fn();

    await checkOpenFilesOnDisk({
      documentsStore: store,
      files: {
        fileHash: async () => {
          throw new Error("permission denied");
        },
        loadFile: vi.fn(),
      },
      sha256: fakeSha,
      acknowledgedHashes: new Map(),
      onMissingChange: onMissing,
      onConflict: vi.fn(),
      onError,
    });

    expect(onMissing).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
  });
});
