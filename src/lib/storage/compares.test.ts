import { describe, expect, it } from "vitest";
import { createCompareRepository, createMemoryCompareRepository } from "@/lib/storage/compares";
import { createTestDb } from "@/lib/storage/test-db";

const sample = {
  id: "a",
  name: "Config 100%",
  leftText: "one",
  rightText: "two",
  leftLabel: "old.txt",
  rightLabel: "new.txt",
  view: "text" as const,
};

describe.each([
  ["sqlite", async (now: () => number) => createCompareRepository(await createTestDb(), now)],
  ["memory", async (now: () => number) => createMemoryCompareRepository(now)],
])("%s compare repository", (_name, create) => {
  it("saves, overwrites, renames and removes", async () => {
    let time = 0;
    const repository = await create(() => ++time);

    await repository.save(sample);
    await repository.save({ ...sample, id: "b", name: "Other" });
    await repository.save({ ...sample, rightText: "three" });
    expect(await repository.get("a")).toEqual({ ...sample, rightText: "three" });
    expect((await repository.list()).map((row) => [row.id, row.sizeBytes])).toEqual([
      ["a", 8],
      ["b", 6],
    ]);

    await repository.rename("b", "Renamed");
    expect((await repository.list()).map((row) => row.name)).toEqual(["Renamed", "Config 100%"]);

    await repository.remove("a");
    expect(await repository.get("a")).toBeNull();
  });
});
