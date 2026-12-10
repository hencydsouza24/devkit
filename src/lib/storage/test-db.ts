import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import {
  createDb,
  toProxyResult,
  type Db,
  type SqlExecutor,
} from "@/lib/storage/client";
import { runMigrations } from "@/lib/storage/migrate";

/** In-memory SQLite behind the same executor the Tauri driver uses. Tests only. */
export function createTestExecutor(): SqlExecutor {
  const database = new DatabaseSync(":memory:");
  return async (sql, params, method) => {
    const statement = database.prepare(sql);
    const bound = params as SQLInputValue[];
    if (method === "run") {
      statement.run(...bound);
      return toProxyResult(method, []);
    }
    const rows = statement.all(...bound).map((row) => Object.values(row));
    return toProxyResult(method, rows);
  };
}

export async function createTestDb(): Promise<Db> {
  const executor = createTestExecutor();
  await runMigrations(executor);
  return createDb(executor);
}
