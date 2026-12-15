import { describe, expect, it } from "vitest";
import { createMemoryNoteRepository, createNoteRepository } from "@/lib/storage/notes";
import { createTestDb } from "@/lib/storage/test-db";

describe.each([
  ["sqlite", async (now: () => number) => createNoteRepository(await createTestDb(), now)],
  ["memory", async (now: () => number) => createMemoryNoteRepository(now)],
])("%s note repository", (_name, create) => {
  it("saves, overwrites, renames, lists newest first and removes", async () => {
    let time = 0;
    const repository = await create(() => ++time);
    await repository.save({ id: "a", name: "First", content: "[]" });
    await repository.save({ id: "b", name: "Second", content: "[]" });
    await repository.save({ id: "a", name: "First", content: "[1]" });
    expect((await repository.list()).map((row) => [row.id, row.sizeBytes])).toEqual([["a", 3], ["b", 2]]);
    await repository.rename("b", "Renamed");
    expect(await repository.get("b")).toEqual({ id: "b", name: "Renamed", content: "[]" });
    await repository.addVersion({ id: "a", name: "First", content: "[1]" }, "one");
    await repository.addVersion({ id: "a", name: "First", content: "[2]" }, "two");
    expect((await repository.versions("a")).map((v) => [v.message, v.content])).toEqual([["two", "[2]"], ["one", "[1]"]]);
    await repository.remove("a");
    expect(await repository.versions("a")).toEqual([]);
    expect(await repository.get("a")).toBeNull();
  });
});
