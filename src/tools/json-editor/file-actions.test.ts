import { beforeEach, describe, expect, it, vi } from "vitest";
import { FileError } from "@/lib/files/files";
import type { DocumentRepository } from "@/lib/storage/documents";
import type { RecentFilesRepository } from "@/lib/storage/recent-files";
import {
  baseName,
  createFileActions,
  type FileActions,
  type FilesPort,
} from "@/tools/json-editor/file-actions";
import { SIZE_LIMITS, sha256Hex } from "@/tools/json-editor/logic/content";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import type { SaveFormat } from "@/tools/json-editor/actions";
import { startPersistence, type Persistence } from "@/tools/json-editor/store/persistence";
import { createWorkspaceOps } from "@/tools/json-editor/workspace-ops";

interface Disk {
  [path: string]: string;
}

interface Harness extends Persistence {
  repository: DocumentRepository;
  recent: RecentFilesRepository;
  disk: Disk;
  files: { [K in keyof FilesPort]: ReturnType<typeof vi.fn> } & FilesPort;
  actions: FileActions;
  format: { current: SaveFormat };
}

async function setup(initial: Disk = {}): Promise<Harness> {
  const repository = createMemoryDocumentRepository();
  const recent = createMemoryRecentFilesRepository();
  const persistence = await startPersistence({
    documents: repository,
    workspaceState: createMemoryWorkspaceStateRepository(),
    delayMs: 60_000,
  });
  const disk: Disk = { ...initial };
  const files = {
    pickFileToOpen: vi.fn(async () => null as string | null),
    pickFileToSave: vi.fn(async () => null as string | null),
    loadFile: vi.fn(async (path: string) => {
      const text = disk[path];
      if (text === undefined) {
        throw new FileError("unreadable", new Error("No such file or directory (os error 2)"));
      }
      return { path, text, hash: await sha256Hex(text), hadBom: false };
    }),
    saveFile: vi.fn(async (path: string, text: string) => {
      disk[path] = text;
      return sha256Hex(text);
    }),
    fileHash: vi.fn(async (path: string) => {
      const text = disk[path];
      return text === undefined ? null : sha256Hex(text);
    }),
    onFilesDropped: vi.fn(async () => () => undefined),
  };
  const ops = createWorkspaceOps({ ...persistence, repository });
  const format = { current: "keep" as SaveFormat };
  const actions = createFileActions({
    documentsStore: persistence.documentsStore,
    repository,
    recentFiles: recent,
    files,
    ops,
    getSaveFormat: () => format.current,
  });
  return { ...persistence, repository, recent, disk, files, actions, format };
}

let h: Harness;
beforeEach(async () => {
  h = await setup({
    "/data/orders.json": '{\n    "id": 12345678901234567890,\n    "price": 1.10\n}',
  });
});

const firstTab = () => h.tabsStore.getState().layout.tabs[0]!;
const panel = () => ({ tabId: firstTab().id, side: "left" as const });
const doc = (id: string) => h.documentsStore.getState().documents[id]!;

describe("baseName", () => {
  it("takes the last path segment on either separator", () => {
    expect(baseName("/a/b/c.json")).toBe("c.json");
    expect(baseName("C:\\a\\b.json")).toBe("b.json");
    expect(baseName("plain.json")).toBe("plain.json");
  });
});

describe("openFileInPanel", () => {
  it("opens a file as a file document in the panel and remembers it", async () => {
    const result = await h.actions.openFileInPanel(panel(), "/data/orders.json");
    expect(result.ok).toBe(true);
    const id = firstTab().left.documentId;
    expect(doc(id)).toMatchObject({
      name: "orders.json",
      kind: "file",
      sourcePath: "/data/orders.json",
      dirty: false,
      tooLargeToStore: false,
    });
    expect(doc(id).baseHash).toBe(await sha256Hex(h.disk["/data/orders.json"]!));
    expect(doc(id).text).toContain("12345678901234567890");
    expect(await h.recent.list()).toEqual(["/data/orders.json"]);
    expect((await h.repository.get(id))?.sourcePath).toBe("/data/orders.json");
  });

  it("does not store a file over the autosave limit but keeps it in memory", async () => {
    const big = "1".repeat(SIZE_LIMITS.autosaveBytes + 1);
    h.disk["/data/big.json"] = big;
    const result = await h.actions.openFileInPanel(panel(), "/data/big.json");
    expect(result.ok).toBe(true);
    const id = firstTab().left.documentId;
    expect(doc(id).tooLargeToStore).toBe(true);
    expect(doc(id).text).toBe(big);
    expect(doc(id).dirty).toBe(false);
    expect((await h.repository.get(id))?.content).toBe("");
  });

  it("opens in a new tab", async () => {
    await h.actions.openFileInNewTab("/data/orders.json");
    const layout = h.tabsStore.getState().layout;
    expect(layout.tabs).toHaveLength(2);
    expect(doc(layout.tabs[1]!.left.documentId).sourcePath).toBe("/data/orders.json");
  });

  it("explains a file that is not UTF-8, too large, or unreadable", async () => {
    const cases: [FileError["reason"], RegExp][] = [
      ["not-utf8", /not valid UTF-8/],
      ["too-large", /100 MB/],
      ["unreadable", /could not be read/],
    ];
    for (const [reason, message] of cases) {
      h.files.loadFile.mockRejectedValueOnce(new FileError(reason, new Error("permission denied")));
      const result = await h.actions.openFileInPanel(panel(), "/data/x.json");
      expect(result).toMatchObject({ ok: false, reason });
      if (!result.ok) expect(result.message).toMatch(message);
    }
    expect(h.tabsStore.getState().layout.tabs).toHaveLength(1);
    expect(await h.recent.list()).toEqual([]);
  });

  it("removes a missing file from recent files and says so", async () => {
    await h.recent.add("/data/gone.json");
    const result = await h.actions.openFileInPanel(panel(), "/data/gone.json");
    expect(result).toMatchObject({ ok: false, reason: "missing" });
    if (!result.ok) expect(result.message).toBe("“gone.json” no longer exists. Removed from recent files.");
    expect(await h.recent.list()).toEqual([]);
  });

  it("reports an unexpected failure instead of throwing", async () => {
    h.files.loadFile.mockRejectedValueOnce(new Error("boom"));
    expect(await h.actions.openFileInPanel(panel(), "/data/x.json")).toEqual({
      ok: false,
      reason: "failed",
      message: "Could not open “x.json”: boom",
    });
  });
});

describe("saveDocument", () => {
  async function openOrders(): Promise<string> {
    await h.actions.openFileInPanel(panel(), "/data/orders.json");
    return firstTab().left.documentId;
  }

  it("writes back with the loaded file's indent and clears the draft", async () => {
    const id = await openOrders();
    await h.documentsStore.getState().setText(id, '{"id":12345678901234567890,"price":1.10,"n":[1]}');
    expect(doc(id).dirty).toBe(true);
    const result = await h.actions.saveDocument(id, { as: false });
    expect(result).toEqual({ status: "saved", path: "/data/orders.json" });
    expect(h.disk["/data/orders.json"]).toBe(
      '{\n    "id": 12345678901234567890,\n    "price": 1.10,\n    "n": [\n        1\n    ]\n}',
    );
    expect(doc(id).dirty).toBe(false);
    expect(doc(id).text).toBe(h.disk["/data/orders.json"]);
    expect(doc(id).baseHash).toBe(await sha256Hex(h.disk["/data/orders.json"]!));
  });

  it("follows the save format setting", async () => {
    const id = await openOrders();
    h.format.current = "compact";
    await h.actions.saveDocument(id, { as: false });
    expect(h.disk["/data/orders.json"]).toBe('{"id":12345678901234567890,"price":1.10}');
    expect(doc(id).dirty).toBe(false);
  });

  it("writes an invalid document unchanged", async () => {
    const id = await openOrders();
    await h.documentsStore.getState().setText(id, "{'broken': ");
    await h.actions.saveDocument(id, { as: false });
    expect(h.disk["/data/orders.json"]).toBe("{'broken': ");
  });

  it("asks before overwriting a file that changed on disk, and overwrites when told", async () => {
    const id = await openOrders();
    await h.documentsStore.getState().setText(id, '{"mine":true}');
    h.disk["/data/orders.json"] = '{"theirs":true}';
    expect(await h.actions.saveDocument(id, { as: false })).toEqual({ status: "conflict" });
    expect(h.files.saveFile).not.toHaveBeenCalled();
    expect(h.disk["/data/orders.json"]).toBe('{"theirs":true}');
    const result = await h.actions.saveDocument(id, { as: false, overwrite: true });
    expect(result.status).toBe("saved");
    expect(h.disk["/data/orders.json"]).toContain('"mine"');
  });

  it("treats a file that can no longer be hashed as changed", async () => {
    const id = await openOrders();
    h.files.fileHash.mockRejectedValueOnce(new FileError("not-utf8"));
    expect(await h.actions.saveDocument(id, { as: false })).toEqual({ status: "conflict" });
  });

  it("recreates a file that was deleted", async () => {
    const id = await openOrders();
    delete h.disk["/data/orders.json"];
    expect((await h.actions.saveDocument(id, { as: false })).status).toBe("saved");
    expect(h.disk["/data/orders.json"]).toBeDefined();
  });

  it("asks for a path when the document has none, and can be cancelled", async () => {
    const id = firstTab().left.documentId;
    await h.documentsStore.getState().setText(id, '{"a":1}');
    expect(await h.actions.saveDocument(id, { as: false })).toEqual({ status: "cancelled" });
    expect(h.files.pickFileToSave).toHaveBeenCalledWith("Untitled 1");
    expect(h.files.saveFile).not.toHaveBeenCalled();
  });

  it("turns a scratch document into a file document named after the file", async () => {
    const id = firstTab().left.documentId;
    await h.documentsStore.getState().setText(id, '{"a":1}');
    h.files.pickFileToSave.mockResolvedValueOnce("/out/new.json");
    const result = await h.actions.saveDocument(id, { as: false });
    expect(result).toEqual({ status: "saved", path: "/out/new.json" });
    expect(doc(id)).toMatchObject({
      name: "new.json",
      kind: "file",
      sourcePath: "/out/new.json",
      dirty: false,
    });
    expect(h.disk["/out/new.json"]).toBe('{\n  "a": 1\n}');
    expect(await h.recent.list()).toEqual(["/out/new.json"]);
  });

  it("Save As always asks for a path and moves the document there", async () => {
    const id = await openOrders();
    h.files.pickFileToSave.mockResolvedValueOnce("/data/copy.json");
    await h.actions.saveDocument(id, { as: true });
    expect(doc(id).sourcePath).toBe("/data/copy.json");
    expect(doc(id).name).toBe("orders.json");
    expect(h.disk["/data/copy.json"]).toBeDefined();
  });

  it("reports a write failure and leaves the document untouched", async () => {
    const id = await openOrders();
    await h.documentsStore.getState().setText(id, '{"a":1}');
    h.files.saveFile.mockRejectedValueOnce(new Error("read-only volume"));
    const result = await h.actions.saveDocument(id, { as: false });
    expect(result).toEqual({
      status: "error",
      message: "Could not save “orders.json”: read-only volume",
    });
    expect(doc(id).dirty).toBe(true);
    expect(doc(id).text).toBe('{"a":1}');
  });

  it("does not overwrite text typed while the file was being written", async () => {
    const id = await openOrders();
    await h.documentsStore.getState().setText(id, '{"a":1}');
    h.files.saveFile.mockImplementationOnce(async (path: string, text: string) => {
      h.disk[path] = text;
      await h.documentsStore.getState().setText(id, '{"a":1,"typed":2}');
      return sha256Hex(text);
    });
    await h.actions.saveDocument(id, { as: false });
    expect(doc(id).text).toBe('{"a":1,"typed":2}');
    expect(doc(id).dirty).toBe(true);
  });

  it("reports a document that is not open", async () => {
    expect(await h.actions.saveDocument("nope", { as: false })).toEqual({
      status: "error",
      message: "Document is not open",
    });
  });
});
