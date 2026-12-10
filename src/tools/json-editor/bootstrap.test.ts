import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/lib/storage/test-db";
import { bootstrap } from "@/tools/json-editor/bootstrap";
import type { FilesPort } from "@/tools/json-editor/file-actions";

const files: FilesPort = {
  pickFileToOpen: async () => null,
  pickFileToSave: async () => null,
  loadFile: () => Promise.reject(new Error("unused")),
  saveFile: () => Promise.reject(new Error("unused")),
  fileHash: async () => null,
  onFilesDropped: async () => () => undefined,
};

afterEach(() => vi.restoreAllMocks());

describe("bootstrap", () => {
  it("persists to the database when it opens", async () => {
    const db = await createTestDb();
    const runtime = await bootstrap({ openDb: async () => db, files });
    expect(runtime.persistent).toBe(true);
    expect(await runtime.library.list()).toHaveLength(1);
  });

  it("falls back to memory when the database cannot open, and still works", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const runtime = await bootstrap({
      openDb: () => Promise.reject(new Error("no such plugin")),
      files,
    });
    expect(runtime.persistent).toBe(false);
    expect(error).toHaveBeenCalled();
    const { tabs } = runtime.tabsStore.getState().layout;
    expect(tabs).toHaveLength(1);
    const id = tabs[0]!.left.documentId;
    await runtime.documentsStore.getState().setText(id, "[1]");
    await runtime.autosaver.flush();
    expect((await runtime.library.get(id))?.content).toBe("[1]");
    expect((await runtime.ops.newTab()).length).toBeGreaterThan(0);
  });

  it("falls back to memory when restoring from the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = await createTestDb();
    const broken = new Proxy(db, {
      get(target, property, receiver) {
        if (property === "select") throw new Error("database is locked");
        return Reflect.get(target, property, receiver);
      },
    });
    const runtime = await bootstrap({ openDb: async () => broken, files });
    expect(runtime.persistent).toBe(false);
  });
});
