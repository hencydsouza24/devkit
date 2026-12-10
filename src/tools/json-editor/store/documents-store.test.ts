import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDocumentRepository,
  type DocumentRepository,
} from "@/lib/storage/documents";
import { createTestDb } from "@/lib/storage/test-db";
import { SIZE_LIMITS, sha256Hex } from "@/tools/json-editor/logic/content";
import { createAutosaver } from "@/tools/json-editor/store/autosaver";
import {
  createDocumentSaver,
  createDocumentsStore,
  type DocumentsStore,
} from "@/tools/json-editor/store/documents-store";

interface Harness {
  repository: DocumentRepository;
  store: DocumentsStore;
  schedule: ReturnType<typeof vi.fn<(id: string) => void>>;
  flush: ReturnType<typeof vi.fn<(id?: string) => Promise<void>>>;
  cancel: ReturnType<typeof vi.fn<(id: string) => void>>;
}

async function setup(hash?: (text: string) => Promise<string>): Promise<Harness> {
  const repository = createDocumentRepository(await createTestDb());
  const schedule = vi.fn<(id: string) => void>();
  const flush = vi.fn<(id?: string) => Promise<void>>().mockResolvedValue(undefined);
  const cancel = vi.fn<(id: string) => void>();
  const store = createDocumentsStore({
    repository,
    autosaver: { schedule, flush, cancel, pending: () => [] },
    hash,
  });
  return { repository, store, schedule, flush, cancel };
}

const doc = (h: Harness, id: string) => h.store.getState().documents[id];

describe("documents store", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await setup();
  });

  describe("scratch documents", () => {
    it("openScratch creates a numbered scratch document in the library", async () => {
      const first = await h.store.getState().openScratch();
      const second = await h.store.getState().openScratch();
      expect([first.name, second.name]).toEqual(["Untitled 1", "Untitled 2"]);
      expect(first.kind).toBe("scratch");
      expect((await h.repository.get(first.id))?.kind).toBe("scratch");
      expect(doc(h, first.id)).toEqual(first);
    });

    it("gives two concurrent openScratch calls distinct names", async () => {
      const [a, b, c] = await Promise.all([
        h.store.getState().openScratch(),
        h.store.getState().openScratch(),
        h.store.getState().openScratch(),
      ]);
      expect(new Set([a.name, b.name, c.name]).size).toBe(3);
      expect((await h.repository.list()).length).toBe(3);
    });

    it("keeps creating after a failed create", async () => {
      const create = vi
        .spyOn(h.repository, "create")
        .mockRejectedValueOnce(new Error("db down"));
      await expect(h.store.getState().openScratch()).rejects.toThrow("db down");
      create.mockRestore();
      await expect(h.store.getState().openScratch()).resolves.toMatchObject({
        name: "Untitled 1",
      });
    });

    it("is never dirty and schedules an autosave on edit", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, '{"a":1}');
      expect(doc(h, id)).toMatchObject({ text: '{"a":1}', dirty: false });
      expect(h.schedule).toHaveBeenCalledWith(id);
    });

    it("renaming a scratch document makes it an ordinary library document", async () => {
      const { id } = await h.store.getState().openScratch();
      h.store.getState().rename(id, "  Orders  ");
      expect(doc(h, id)).toMatchObject({ name: "Orders", kind: "library" });
      expect(h.schedule).toHaveBeenCalledWith(id);
    });

    it("ignores a blank rename", async () => {
      const { id } = await h.store.getState().openScratch();
      h.store.getState().rename(id, "   ");
      expect(doc(h, id)).toMatchObject({ name: "Untitled 1", kind: "scratch" });
    });
  });

  describe("library documents", () => {
    it("are never dirty", async () => {
      const record = await h.repository.create({ name: "Lib", content: "{}", kind: "library" });
      await h.store.getState().openFromRecord(record);
      await h.store.getState().setText(record.id, "[1]");
      expect(doc(h, record.id)?.dirty).toBe(false);
    });
  });

  describe("file documents", () => {
    const base = '{"a":1}';
    async function openFile(): Promise<string> {
      const record = await h.repository.create({
        name: "a.json",
        content: base,
        kind: "file",
        sourcePath: "/tmp/a.json",
        baseHash: await sha256Hex(base),
      });
      await h.store.getState().openFromRecord(record);
      return record.id;
    }

    it("opens clean when the stored text matches the base", async () => {
      const id = await openFile();
      expect(doc(h, id)).toMatchObject({ dirty: false, kind: "file", sourcePath: "/tmp/a.json" });
    });

    it("opens dirty when the stored draft differs from the base (crash restore)", async () => {
      const record = await h.repository.create({
        name: "a.json",
        content: '{"a":2}',
        kind: "file",
        sourcePath: "/tmp/a.json",
        baseHash: await sha256Hex(base),
      });
      await h.store.getState().openFromRecord(record);
      expect(doc(h, record.id)?.dirty).toBe(true);
    });

    it("sets dirty when the hash differs and clears it when text returns to the base", async () => {
      const id = await openFile();
      await h.store.getState().setText(id, '{"a":2}');
      expect(doc(h, id)?.dirty).toBe(true);
      await h.store.getState().setText(id, base);
      expect(doc(h, id)?.dirty).toBe(false);
    });

    it("lets a later setText win over an earlier in-flight hash", async () => {
      const gates = new Map<string, () => void>();
      const slow = (text: string) =>
        new Promise<string>((resolve) => {
          const run = () => void sha256Hex(text).then(resolve);
          if (text === "EDIT") gates.set(text, run);
          else run();
        });
      const racing = await setup(slow);
      const record = await racing.repository.create({
        name: "a.json",
        content: base,
        kind: "file",
        sourcePath: "/tmp/a.json",
        baseHash: await sha256Hex(base),
      });
      await racing.store.getState().openFromRecord(record);

      const first = racing.store.getState().setText(record.id, "EDIT");
      const second = racing.store.getState().setText(record.id, base);
      await second;
      expect(racing.store.getState().documents[record.id]?.dirty).toBe(false);
      gates.get("EDIT")?.();
      await first;
      const final = racing.store.getState().documents[record.id];
      expect(final?.text).toBe(base);
      expect(final?.dirty).toBe(false);
    });

    it("markSaved records path and hash, clears dirty, and promotes scratch to file", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, base);
      await h.store
        .getState()
        .markSaved(id, { sourcePath: "/tmp/new.json", baseHash: await sha256Hex(base) });
      expect(doc(h, id)).toMatchObject({
        kind: "file",
        sourcePath: "/tmp/new.json",
        dirty: false,
      });
      await h.store.getState().setText(id, "[]");
      expect(doc(h, id)?.dirty).toBe(true);
    });

    it("markSaved stays dirty if the text changed after the saved content", async () => {
      const id = await openFile();
      await h.store.getState().setText(id, '{"a":3}');
      await h.store
        .getState()
        .markSaved(id, { sourcePath: "/tmp/a.json", baseHash: await sha256Hex('{"a":2}') });
      expect(doc(h, id)?.dirty).toBe(true);
    });
  });

  describe("size policy", () => {
    const huge = "x".repeat(SIZE_LIMITS.autosaveBytes + 1);

    it("flags a document over the autosave limit and does not schedule it", async () => {
      const { id } = await h.store.getState().openScratch();
      h.schedule.mockClear();
      await h.store.getState().setText(id, huge);
      expect(doc(h, id)?.tooLargeToStore).toBe(true);
      expect(h.schedule).not.toHaveBeenCalled();
    });

    it("clears the flag and resumes autosave when the text shrinks", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, huge);
      h.schedule.mockClear();
      await h.store.getState().setText(id, "{}");
      expect(doc(h, id)?.tooLargeToStore).toBe(false);
      expect(h.schedule).toHaveBeenCalledWith(id);
    });

    it("counts bytes, not characters", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, "é".repeat(SIZE_LIMITS.autosaveBytes / 2 + 1));
      expect(doc(h, id)?.tooLargeToStore).toBe(true);
    });

    it("the saver never writes a too-large document", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, "small");
      const save = createDocumentSaver(h.repository, (docId) => doc(h, docId));
      await save(id);
      expect((await h.repository.get(id))?.content).toBe("small");
      await h.store.getState().setText(id, huge);
      await save(id);
      expect((await h.repository.get(id))?.content).toBe("small");
    });
  });

  describe("saver", () => {
    it("writes text, name, kind, path and hash to the repository", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, "[1]");
      h.store.getState().rename(id, "Nums");
      await createDocumentSaver(h.repository, (docId) => doc(h, docId))(id);
      expect(await h.repository.get(id)).toMatchObject({
        content: "[1]",
        name: "Nums",
        kind: "library",
      });
    });

    it("rejects for a pending id whose document is not open", async () => {
      await expect(
        createDocumentSaver(h.repository, () => undefined)("missing"),
      ).rejects.toThrow("Cannot save document missing: it is not open");
    });
  });

  describe("close", () => {
    it("flushes only that id, cancels it, then removes the document", async () => {
      const { id } = await h.store.getState().openScratch();
      const result = await h.store.getState().close(id);
      expect(h.flush).toHaveBeenCalledWith(id);
      expect(h.cancel).toHaveBeenCalledWith(id);
      expect(doc(h, id)).toBeUndefined();
      expect(result).toEqual({ stored: true });
    });

    it("keeps the document loaded, with its text, when the flush fails, and rethrows", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, '{"precious":1}');
      h.flush.mockRejectedValueOnce(new Error("db down"));
      await expect(h.store.getState().close(id)).rejects.toThrow("db down");
      expect(doc(h, id)?.text).toBe('{"precious":1}');
      expect(h.cancel).not.toHaveBeenCalled();
    });

    it("reports stored: false for a document too large to store", async () => {
      const { id } = await h.store.getState().openScratch();
      await h.store.getState().setText(id, "x".repeat(SIZE_LIMITS.autosaveBytes + 1));
      await expect(h.store.getState().close(id)).resolves.toEqual({ stored: false });
      expect(doc(h, id)).toBeUndefined();
    });

    it("closing an unknown id is a no-op", async () => {
      await expect(h.store.getState().close("nope")).resolves.toEqual({ stored: true });
      expect(h.flush).not.toHaveBeenCalled();
    });
  });

  describe("close with a real autosaver", () => {
    async function live() {
      const repository = createDocumentRepository(await createTestDb());
      let store: DocumentsStore | undefined;
      const save = createDocumentSaver(repository, (id) => store?.getState().documents[id]);
      const failing = new Set<string>();
      const autosaver = createAutosaver({
        save: (id) => (failing.has(id) ? Promise.reject(new Error("db down")) : save(id)),
        onError: () => undefined,
      });
      store = createDocumentsStore({ repository, autosaver });
      return { repository, store, autosaver, failing };
    }

    it("persists the text and clears the pending marker on a successful close", async () => {
      const { repository, store, autosaver } = await live();
      const { id } = await store.getState().openScratch();
      await store.getState().setText(id, "[1]");
      expect(autosaver.pending()).toEqual([id]);
      await store.getState().close(id);
      expect((await repository.get(id))?.content).toBe("[1]");
      expect(autosaver.pending()).toEqual([]);
    });

    it("a failed close keeps the text, the pending marker and the retry, never silently succeeding", async () => {
      const { repository, store, autosaver, failing } = await live();
      const { id } = await store.getState().openScratch();
      await store.getState().setText(id, "[42]");
      failing.add(id);
      await expect(store.getState().close(id)).rejects.toThrow("db down");
      expect(store.getState().documents[id]?.text).toBe("[42]");
      expect(autosaver.pending()).toEqual([id]);
      failing.delete(id);
      await store.getState().close(id);
      expect((await repository.get(id))?.content).toBe("[42]");
      expect(store.getState().documents[id]).toBeUndefined();
    });

    it("another document's failure does not block closing this one", async () => {
      const { repository, store, autosaver, failing } = await live();
      const a = await store.getState().openScratch();
      const b = await store.getState().openScratch();
      await store.getState().setText(a.id, "[a]");
      await store.getState().setText(b.id, "[b]");
      failing.add(b.id);
      await store.getState().close(a.id);
      expect((await repository.get(a.id))?.content).toBe("[a]");
      expect(autosaver.pending()).toEqual([b.id]);
      expect(store.getState().documents[b.id]?.text).toBe("[b]");
    });

    it("saves an edit made while the close flush was running", async () => {
      const { repository, store } = await live();
      const { id } = await store.getState().openScratch();
      await store.getState().setText(id, "first");
      const realUpdate = repository.update.bind(repository);
      let release: () => void = () => {};
      const started = new Promise<void>((resolve) => {
        vi.spyOn(repository, "update").mockImplementationOnce(async (docId, patch) => {
          resolve();
          await new Promise<void>((done) => {
            release = done;
          });
          await realUpdate(docId, patch);
        });
      });
      const closing = store.getState().close(id);
      await started;
      await store.getState().setText(id, "second");
      release();
      await closing;
      expect((await repository.get(id))?.content).toBe("second");
    });
  });

  it("openFromRecord does not replace a document that is already open", async () => {
    const record = await h.repository.create({ name: "L", content: "[1]", kind: "library" });
    await h.store.getState().openFromRecord(record);
    await h.store.getState().setText(record.id, "[2]");
    await h.store.getState().openFromRecord(record);
    expect(doc(h, record.id)?.text).toBe("[2]");
  });

  it("setText on an unknown id does nothing", async () => {
    await expect(h.store.getState().setText("nope", "x")).resolves.toBeUndefined();
    expect(h.schedule).not.toHaveBeenCalled();
  });
});
