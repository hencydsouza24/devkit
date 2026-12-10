import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb } from "@/lib/storage/client";
import { createTestDb, createTestExecutor } from "@/lib/storage/test-db";
import { documents } from "@/lib/storage/schema";

describe("sqlite-proxy executor contract", () => {
  it("returns positional rows for all and values, one array per row", async () => {
    const executor = createTestExecutor();
    await executor("CREATE TABLE t (a integer, b text)", [], "run");
    await executor("INSERT INTO t VALUES (1, 'x'), (2, 'y')", [], "run");
    expect(await executor("SELECT a, b FROM t ORDER BY a", [], "all")).toEqual({
      rows: [
        [1, "x"],
        [2, "y"],
      ],
    });
    expect(
      await executor("SELECT a, b FROM t ORDER BY a", [], "values"),
    ).toEqual({
      rows: [
        [1, "x"],
        [2, "y"],
      ],
    });
  });

  it("returns a single flat array for get, and no rows when nothing matches", async () => {
    const executor = createTestExecutor();
    await executor("CREATE TABLE t (a integer, b text)", [], "run");
    await executor("INSERT INTO t VALUES (1, 'x')", [], "run");
    expect(await executor("SELECT a, b FROM t", [], "get")).toEqual({
      rows: [1, "x"],
    });
    expect(
      (await executor("SELECT a, b FROM t WHERE a = 9", [], "get")).rows,
    ).toBeUndefined();
    expect(await executor("INSERT INTO t VALUES (2, 'y')", [], "run")).toEqual({
      rows: [],
    });
  });

  it("lets drizzle map positional rows back to typed objects", async () => {
    const db = await createTestDb();
    await db.insert(documents).values({
      id: "d1",
      name: "n",
      content: "c",
      kind: "library",
      createdAt: 1,
      updatedAt: 2,
    });
    const [row] = await db.select().from(documents);
    expect(row).toEqual({
      id: "d1",
      name: "n",
      content: "c",
      kind: "library",
      sourcePath: null,
      baseHash: null,
      createdAt: 1,
      updatedAt: 2,
    });
    expect(
      await db
        .select()
        .from(documents)
        .where(sql`1 = 0`)
        .get(),
    ).toBeUndefined();
    expect((await db.select().from(documents).get())?.id).toBe("d1");
  });

  it("builds a db from any executor", () => {
    expect(createDb(createTestExecutor())).toBeDefined();
  });
});
