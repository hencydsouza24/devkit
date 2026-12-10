import { desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/storage/client";
import { recentFiles } from "@/lib/storage/schema";

export interface RecentFilesRepository {
  add(path: string): Promise<void>;
  list(limit?: number): Promise<string[]>;
  remove(path: string): Promise<void>;
}

const DEFAULT_LIMIT = 20;

export function createRecentFilesRepository(
  db: Db,
  now: () => number = Date.now,
): RecentFilesRepository {
  return {
    async add(path) {
      const openedAt = now();
      await db
        .insert(recentFiles)
        .values({ path, openedAt })
        .onConflictDoUpdate({ target: recentFiles.path, set: { openedAt } });
    },
    async list(limit = DEFAULT_LIMIT) {
      const rows = await db
        .select({ path: recentFiles.path })
        .from(recentFiles)
        .orderBy(desc(recentFiles.openedAt))
        .limit(limit);
      return rows.map((row) => row.path);
    },
    async remove(path) {
      await db.delete(recentFiles).where(eq(recentFiles.path, path));
    },
  };
}
