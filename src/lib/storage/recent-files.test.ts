import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/lib/storage/test-db";
import {
  createRecentFilesRepository,
  type RecentFilesRepository,
} from "@/lib/storage/recent-files";

let repo: RecentFilesRepository;

beforeEach(async () => {
  let clock = 1000;
  repo = createRecentFilesRepository(await createTestDb(), () => (clock += 10));
});

describe("recent files", () => {
  it("lists newest first", async () => {
    await repo.add("/a.json");
    await repo.add("/b.json");
    await repo.add("/c.json");
    expect(await repo.list()).toEqual(["/c.json", "/b.json", "/a.json"]);
  });

  it("keeps paths unique and moves a re-added path to the front", async () => {
    await repo.add("/a.json");
    await repo.add("/b.json");
    await repo.add("/a.json");
    expect(await repo.list()).toEqual(["/a.json", "/b.json"]);
  });

  it("honours the limit", async () => {
    for (const path of ["/a", "/b", "/c", "/d"]) await repo.add(path);
    expect(await repo.list(2)).toEqual(["/d", "/c"]);
  });

  it("removes a path and ignores an unknown one", async () => {
    await repo.add("/a.json");
    await repo.add("/b.json");
    await repo.remove("/a.json");
    await repo.remove("/missing.json");
    expect(await repo.list()).toEqual(["/b.json"]);
  });
});
