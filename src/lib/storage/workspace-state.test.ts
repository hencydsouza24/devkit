import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/lib/storage/test-db";
import {
  createWorkspaceStateRepository,
  type WorkspaceStateRepository,
} from "@/lib/storage/workspace-state";

let repo: WorkspaceStateRepository;

beforeEach(async () => {
  repo = createWorkspaceStateRepository(await createTestDb());
});

describe("workspace state", () => {
  it("returns null for a missing key", async () => {
    expect(await repo.get("layout")).toBeNull();
  });

  it("round-trips a value and overwrites on set", async () => {
    await repo.set("layout", "one");
    expect(await repo.get("layout")).toBe("one");
    await repo.set("layout", "two");
    expect(await repo.get("layout")).toBe("two");
  });

  it("keeps keys independent", async () => {
    await repo.set("a", "1");
    await repo.set("b", "2");
    expect(await repo.get("a")).toBe("1");
    expect(await repo.get("b")).toBe("2");
  });
});
