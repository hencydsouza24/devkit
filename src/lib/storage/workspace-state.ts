import { eq } from "drizzle-orm";
import type { Db } from "@/lib/storage/client";
import { workspaceState } from "@/lib/storage/schema";

export interface WorkspaceStateRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export function createWorkspaceStateRepository(
  db: Db,
): WorkspaceStateRepository {
  return {
    async get(key) {
      const [row] = await db
        .select({ value: workspaceState.value })
        .from(workspaceState)
        .where(eq(workspaceState.key, key));
      return row?.value ?? null;
    },
    async set(key, value) {
      await db
        .insert(workspaceState)
        .values({ key, value })
        .onConflictDoUpdate({ target: workspaceState.key, set: { value } });
    },
  };
}
