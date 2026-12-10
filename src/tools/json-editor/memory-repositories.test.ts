import { beforeEach, describe, expect, it } from "vitest";
import type { DocumentRepository } from "@/lib/storage/documents";
import type { RecentFilesRepository } from "@/lib/storage/recent-files";
import type { WorkspaceStateRepository } from "@/lib/storage/workspace-state";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";

describe("memory document repository", () => {
  let repo: DocumentRepository;
  let clock: number;
  beforeEach(() => {
    clock = 1000;
    repo = createMemoryDocumentRepository(() => (clock += 10));
  });

  it("creates with defaults and round-trips every field", async () => {
    const scratch = await repo.create({ kind: "scratch" });
    expect(scratch).toMatchObject({
      name: "Untitled 1",
      content: "",
      kind: "scratch",
      sourcePath: null,
      baseHash: null,
    });
    expect(scratch.createdAt).toBe(scratch.updatedAt);
    const file = await repo.create({
      name: "Orders",
      content: '{"a":1}',
      kind: "file",
      sourcePath: "/tmp/orders.json",
      baseHash: "abc",
    });
    expect(await repo.get(file.id)).toEqual(file);
    expect(await repo.get("nope")).toBeNull();
  });

  it("returns copies, so callers cannot mutate stored records", async () => {
    const created = await repo.create({ name: "a", kind: "library" });
    created.name = "changed";
    expect((await repo.get(created.id))?.name).toBe("a");
  });

  it("updates the patched fields and bumps updatedAt only; unknown id is ignored", async () => {
    const created = await repo.create({ name: "a", content: "1", kind: "scratch" });
    await repo.update(created.id, { name: "b", content: "2", kind: "library" });
    const updated = await repo.get(created.id);
    expect(updated).toMatchObject({ name: "b", content: "2", kind: "library" });
    expect(updated?.createdAt).toBe(created.createdAt);
    expect(updated?.updatedAt).toBeGreaterThan(created.updatedAt);
    await expect(repo.update("nope", { name: "x" })).resolves.toBeUndefined();
  });

  it("can clear source path and base hash", async () => {
    const created = await repo.create({ kind: "file", sourcePath: "/x", baseHash: "h" });
    await repo.update(created.id, { sourcePath: null, baseHash: null });
    expect(await repo.get(created.id)).toMatchObject({ sourcePath: null, baseHash: null });
  });

  it("removes, and is safe to repeat", async () => {
    const created = await repo.create({ kind: "library", name: "x" });
    await repo.remove(created.id);
    expect(await repo.get(created.id)).toBeNull();
    await expect(repo.remove(created.id)).resolves.toBeUndefined();
  });

  it("lists newest first without content, with byte size", async () => {
    const first = await repo.create({ name: "first", content: "é", kind: "library" });
    const second = await repo.create({ name: "second", content: "abc", kind: "scratch" });
    await repo.update(first.id, { content: "éé" });
    const list = await repo.list();
    expect(list.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(list[0]).toEqual({
      id: first.id,
      name: "first",
      kind: "library",
      updatedAt: expect.any(Number),
      sizeBytes: 4,
    });
    expect(list[1]?.sizeBytes).toBe(3);
    expect(list[0]).not.toHaveProperty("content");
  });

  it("orders documents created in the same millisecond newest first", async () => {
    const same = createMemoryDocumentRepository(() => 5);
    const a = await same.create({ name: "a", kind: "library" });
    const b = await same.create({ name: "b", kind: "library" });
    expect((await same.list()).map((item) => item.id)).toEqual([b.id, a.id]);
  });

  it("filters by name, case-insensitively and literally", async () => {
    await repo.create({ name: "My JSON notes", kind: "library" });
    await repo.create({ name: "Other", kind: "library" });
    await repo.create({ name: "jsonl export", kind: "library" });
    await repo.create({ name: "100% done", kind: "library" });
    const names = (await repo.list({ query: "jso" })).map((item) => item.name);
    expect(names.sort()).toEqual(["My JSON notes", "jsonl export"]);
    expect((await repo.list({ query: "%" })).map((item) => item.name)).toEqual(["100% done"]);
    expect(await repo.list({ query: "" })).toHaveLength(4);
  });

  it("counts up Untitled names, reuses a freed number and ignores lookalikes", async () => {
    expect(await repo.nextUntitledName()).toBe("Untitled 1");
    const one = await repo.create({ kind: "scratch" });
    expect(one.name).toBe("Untitled 1");
    expect(await repo.nextUntitledName()).toBe("Untitled 2");
    await repo.create({ kind: "scratch" });
    await repo.remove(one.id);
    expect(await repo.nextUntitledName()).toBe("Untitled 1");
    await repo.create({ name: "Untitled 1 copy", kind: "library" });
    await repo.create({ name: "untitled 1", kind: "library" });
    expect(await repo.nextUntitledName()).toBe("Untitled 1");
  });
});

describe("memory workspace state repository", () => {
  let repo: WorkspaceStateRepository;
  beforeEach(() => {
    repo = createMemoryWorkspaceStateRepository();
  });

  it("returns null for an unknown key and overwrites on set", async () => {
    expect(await repo.get("k")).toBeNull();
    await repo.set("k", "1");
    await repo.set("k", "2");
    expect(await repo.get("k")).toBe("2");
  });
});

describe("memory recent files repository", () => {
  let repo: RecentFilesRepository;
  beforeEach(() => {
    repo = createMemoryRecentFilesRepository();
  });

  it("lists newest first, keeps paths unique and honours the limit", async () => {
    for (const path of ["/a", "/b", "/c"]) await repo.add(path);
    await repo.add("/a");
    expect(await repo.list()).toEqual(["/a", "/c", "/b"]);
    expect(await repo.list(2)).toEqual(["/a", "/c"]);
  });

  it("removes a path and ignores an unknown one", async () => {
    await repo.add("/a");
    await repo.add("/b");
    await repo.remove("/a");
    await repo.remove("/missing");
    expect(await repo.list()).toEqual(["/b"]);
  });
});
