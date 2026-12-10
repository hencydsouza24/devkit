import type { SqlExecutor } from "@/lib/storage/client";

const STATEMENT_BREAKPOINT = "--> statement-breakpoint";

export interface MigrationFile {
  name: string;
  sql: string;
}

const bundled = import.meta.glob<string>("./migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

export function bundledMigrations(): MigrationFile[] {
  return Object.entries(bundled)
    .map(([path, sql]) => ({
      name: path.slice(path.lastIndexOf("/") + 1),
      sql,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function runMigrations(
  executor: SqlExecutor,
  migrations: MigrationFile[] = bundledMigrations(),
): Promise<void> {
  await executor(
    "CREATE TABLE IF NOT EXISTS `__migrations` (`name` text PRIMARY KEY NOT NULL, `applied_at` integer NOT NULL)",
    [],
    "run",
  );
  const { rows } = await executor(
    "SELECT `name` FROM `__migrations`",
    [],
    "all",
  );
  const applied = new Set(rows.map((row) => (row as unknown[])[0]));

  const pending = migrations.filter(
    (migration) => !applied.has(migration.name),
  );
  await inOrder(pending, async (migration) => {
    const statements = migration.sql
      .split(STATEMENT_BREAKPOINT)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    await inOrder(statements, (statement) => executor(statement, [], "run"));
    await executor(
      "INSERT INTO `__migrations` (`name`, `applied_at`) VALUES (?, ?)",
      [migration.name, Date.now()],
      "run",
    );
  });
}

/** Statements and files depend on each other, so they must run strictly one after another. */
function inOrder<T>(
  items: T[],
  step: (item: T) => Promise<unknown>,
): Promise<unknown> {
  return items.reduce<Promise<unknown>>(
    (previous, item) => previous.then(() => step(item)),
    Promise.resolve(),
  );
}
