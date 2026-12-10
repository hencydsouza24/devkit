import { describe, expect, it } from "vitest";
import { createTestExecutor } from "@/lib/storage/test-db";
import { bundledMigrations, runMigrations } from "@/lib/storage/migrate";

async function tableNames(
  executor: ReturnType<typeof createTestExecutor>,
): Promise<string[]> {
  const { rows } = await executor(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    [],
    "all",
  );
  return rows.map((row) => (row as string[])[0]);
}

describe("runMigrations", () => {
  it("creates the schema and records each file", async () => {
    const executor = createTestExecutor();
    await runMigrations(executor);
    expect(await tableNames(executor)).toEqual(
      expect.arrayContaining([
        "__migrations",
        "documents",
        "recent_files",
        "workspace_state",
      ]),
    );
    const { rows } = await executor("SELECT name FROM __migrations", [], "all");
    expect(rows.map((row) => (row as string[])[0])).toEqual(
      bundledMigrations().map((migration) => migration.name),
    );
  });

  it("is idempotent: a second run neither throws nor duplicates", async () => {
    const executor = createTestExecutor();
    await runMigrations(executor);
    await expect(runMigrations(executor)).resolves.toBeUndefined();
    const { rows } = await executor(
      "SELECT count(*) FROM __migrations",
      [],
      "all",
    );
    expect(rows[0]).toEqual([bundledMigrations().length]);
  });

  it("applies only unapplied files, in filename order, splitting on statement breakpoints", async () => {
    const executor = createTestExecutor();
    const first = { name: "0000_a.sql", sql: "CREATE TABLE a (id integer);" };
    const second = {
      name: "0001_b.sql",
      sql: "CREATE TABLE b (id integer);\n--> statement-breakpoint\nINSERT INTO b VALUES (1);",
    };
    await runMigrations(executor, [first]);
    await runMigrations(executor, [first, second]);
    const { rows } = await executor("SELECT id FROM b", [], "all");
    expect(rows).toEqual([[1]]);
    expect(await tableNames(executor)).toEqual(
      expect.arrayContaining(["a", "b"]),
    );
  });

  it("ships the migrations in sorted order", () => {
    const names = bundledMigrations().map((migration) => migration.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual([...names].sort());
  });
});
