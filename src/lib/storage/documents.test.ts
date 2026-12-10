import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/lib/storage/test-db";
import {
  createDocumentRepository,
  type DocumentRepository,
} from "@/lib/storage/documents";

let repo: DocumentRepository;
let clock: number;

beforeEach(async () => {
  clock = 1000;
  repo = createDocumentRepository(await createTestDb(), () => (clock += 10));
});

describe("documents: create and get", () => {
  it("round-trips every field", async () => {
    const created = await repo.create({
      name: "Orders",
      content: '{"a":1}',
      kind: "file",
      sourcePath: "/tmp/orders.json",
      baseHash: "abc123",
    });
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.createdAt).toBe(created.updatedAt);
    expect(await repo.get(created.id)).toEqual(created);
    expect(created).toMatchObject({
      name: "Orders",
      content: '{"a":1}',
      kind: "file",
      sourcePath: "/tmp/orders.json",
      baseHash: "abc123",
    });
  });

  it("defaults content, paths and name", async () => {
    const created = await repo.create({ kind: "scratch" });
    expect(created).toMatchObject({
      name: "Untitled 1",
      content: "",
      sourcePath: null,
      baseHash: null,
    });
  });

  it("returns null for an unknown id", async () => {
    expect(await repo.get("nope")).toBeNull();
  });

  it("round-trips unicode and 5 MB content unchanged", async () => {
    const unicode =
      '{"emoji":"🚀","cjk":"日本語","combining":"é","nul":"a\\u0000b"}';
    const big = `"${"é".repeat(2_500_000)}"`;
    const a = await repo.create({
      name: "u",
      content: unicode,
      kind: "library",
    });
    const b = await repo.create({ name: "big", content: big, kind: "library" });
    expect((await repo.get(a.id))?.content).toBe(unicode);
    expect((await repo.get(b.id))?.content).toBe(big);
  });
});

describe("documents: update and remove", () => {
  it("changes the patched fields and bumps updatedAt only", async () => {
    const created = await repo.create({
      name: "a",
      content: "1",
      kind: "scratch",
    });
    await repo.update(created.id, { name: "b", content: "2", kind: "library" });
    const updated = await repo.get(created.id);
    expect(updated).toMatchObject({ name: "b", content: "2", kind: "library" });
    expect(updated?.createdAt).toBe(created.createdAt);
    expect(updated?.updatedAt).toBeGreaterThan(created.updatedAt);
  });

  it("can set and clear source path and base hash", async () => {
    const created = await repo.create({
      kind: "file",
      sourcePath: "/x",
      baseHash: "h",
    });
    await repo.update(created.id, { sourcePath: null, baseHash: null });
    expect(await repo.get(created.id)).toMatchObject({
      sourcePath: null,
      baseHash: null,
    });
  });

  it("ignores an unknown id", async () => {
    await expect(repo.update("nope", { name: "x" })).resolves.toBeUndefined();
  });

  it("remove makes get return null and is safe to repeat", async () => {
    const created = await repo.create({ kind: "library", name: "x" });
    await repo.remove(created.id);
    expect(await repo.get(created.id)).toBeNull();
    await expect(repo.remove(created.id)).resolves.toBeUndefined();
  });
});

describe("documents: list", () => {
  it("lists newest first without content, with byte size", async () => {
    const first = await repo.create({
      name: "first",
      content: "é",
      kind: "library",
    });
    const second = await repo.create({
      name: "second",
      content: "abc",
      kind: "scratch",
    });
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

  it("filters by name case-insensitively", async () => {
    await repo.create({ name: "My JSON notes", kind: "library" });
    await repo.create({ name: "Other", kind: "library" });
    await repo.create({ name: "jsonl export", kind: "library" });
    const names = (await repo.list({ query: "jso" })).map((item) => item.name);
    expect(names.sort()).toEqual(["My JSON notes", "jsonl export"]);
  });

  it("treats percent and underscore in the query literally", async () => {
    await repo.create({ name: "100% done", kind: "library" });
    await repo.create({ name: "a_b", kind: "library" });
    await repo.create({ name: "axb", kind: "library" });
    expect((await repo.list({ query: "%" })).map((item) => item.name)).toEqual([
      "100% done",
    ]);
    expect(
      (await repo.list({ query: "a_b" })).map((item) => item.name),
    ).toEqual(["a_b"]);
  });

  it("returns everything for an empty query", async () => {
    await repo.create({ name: "a", kind: "library" });
    expect(await repo.list({ query: "" })).toHaveLength(1);
  });
});

describe("documents: nextUntitledName", () => {
  it("counts up and reuses a freed number", async () => {
    expect(await repo.nextUntitledName()).toBe("Untitled 1");
    const one = await repo.create({ kind: "scratch" });
    expect(one.name).toBe("Untitled 1");
    expect(await repo.nextUntitledName()).toBe("Untitled 2");
    await repo.create({ kind: "scratch" });
    await repo.remove(one.id);
    expect(await repo.nextUntitledName()).toBe("Untitled 1");
  });

  it("ignores names that merely resemble the pattern", async () => {
    await repo.create({ name: "Untitled 1 copy", kind: "library" });
    await repo.create({ name: "untitled 1", kind: "library" });
    await repo.create({ name: "Untitled", kind: "library" });
    expect(await repo.nextUntitledName()).toBe("Untitled 1");
  });
});
