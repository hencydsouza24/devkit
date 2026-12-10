import { drizzle, type SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import Database from "@tauri-apps/plugin-sql";
import * as schema from "@/lib/storage/schema";
import { runMigrations } from "@/lib/storage/migrate";

export type Db = SqliteRemoteDatabase<typeof schema>;

export type SqlMethod = "run" | "all" | "values" | "get";

/**
 * The drizzle sqlite-proxy callback. `all` and `values` resolve rows as one
 * positional column-value array per row; `get` resolves a single column-value
 * array (undefined when there is no row); `run` resolves no rows.
 */
export type SqlExecutor = (
  sql: string,
  params: unknown[],
  method: SqlMethod,
) => Promise<{ rows: unknown[] }>;

export function createDb(executor: SqlExecutor): Db {
  return drizzle(executor, { schema });
}

/** Shapes positional rows into the result drizzle expects for each method. */
export function toProxyResult(
  method: SqlMethod,
  rows: unknown[][],
): { rows: unknown[] } {
  if (method === "run") return { rows: [] };
  // For a missing `get` row drizzle needs `rows` to be undefined, not `[]`.
  if (method === "get") return { rows: rows[0] as unknown[] };
  return { rows };
}

let tauriDb: Promise<Db> | undefined;

/** Opens `devkit.db` through tauri-plugin-sql and migrates it. Shared across callers. */
export function createTauriDb(): Promise<Db> {
  tauriDb ??= openTauriDb();
  return tauriDb;
}

async function openTauriDb(): Promise<Db> {
  const database = await Database.load("sqlite:devkit.db");
  const executor: SqlExecutor = async (sql, params, method) => {
    if (method === "run") {
      await database.execute(sql, params);
      return toProxyResult(method, []);
    }
    // The plugin returns one object per row keyed by column name, in column order.
    const rows = await database.select<Record<string, unknown>[]>(sql, params);
    return toProxyResult(
      method,
      rows.map((row) => Object.values(row)),
    );
  };
  await runMigrations(executor);
  return createDb(executor);
}
