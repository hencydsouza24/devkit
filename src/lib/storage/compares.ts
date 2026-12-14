import { desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/storage/client";
import { compares } from "@/lib/storage/schema";

export type CompareViewKind = "text" | "json";

export interface CompareContent {
  id: string;
  name: string;
  leftText: string;
  rightText: string;
  leftLabel: string;
  rightLabel: string;
  view: CompareViewKind;
}

export interface CompareSummary {
  id: string;
  name: string;
  updatedAt: number;
  sizeBytes: number;
}

export interface CompareRepository {
  /** Inserts or overwrites the comparison with this id. */
  save(compare: CompareContent): Promise<void>;
  get(id: string): Promise<CompareContent | null>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Newest first. */
  list(): Promise<CompareSummary[]>;
}

export function createCompareRepository(db: Db, now: () => number = Date.now): CompareRepository {
  return {
    async save({ id, name, leftText, rightText, leftLabel, rightLabel, view }) {
      const row = { name, leftText, rightText, leftLabel, rightLabel, view, updatedAt: now() };
      await db
        .insert(compares)
        .values({ id, ...row })
        .onConflictDoUpdate({ target: compares.id, set: row });
    },
    async get(id) {
      const [row] = await db.select().from(compares).where(eq(compares.id, id));
      if (!row) return null;
      const { updatedAt: _updatedAt, ...compare } = row;
      return compare;
    },
    async rename(id, name) {
      await db.update(compares).set({ name, updatedAt: now() }).where(eq(compares.id, id));
    },
    async remove(id) {
      await db.delete(compares).where(eq(compares.id, id));
    },
    async list() {
      return db
        .select({
          id: compares.id,
          name: compares.name,
          updatedAt: compares.updatedAt,
          sizeBytes: sql<number>`length(CAST(${compares.leftText} AS BLOB)) + length(CAST(${compares.rightText} AS BLOB))`,
        })
        .from(compares)
        .orderBy(desc(compares.updatedAt));
    },
  };
}

/** Stand-in when the database is unavailable: saves last until the app quits. */
export function createMemoryCompareRepository(now: () => number = Date.now): CompareRepository {
  const rows = new Map<string, CompareContent & { updatedAt: number }>();
  const bytes = new TextEncoder();
  return {
    async save(compare) {
      rows.set(compare.id, { ...compare, updatedAt: now() });
    },
    async get(id) {
      const row = rows.get(id);
      if (!row) return null;
      const { updatedAt: _updatedAt, ...compare } = row;
      return compare;
    },
    async rename(id, name) {
      const row = rows.get(id);
      if (row) rows.set(id, { ...row, name, updatedAt: now() });
    },
    async remove(id) {
      rows.delete(id);
    },
    async list() {
      return [...rows.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((row) => ({
          id: row.id,
          name: row.name,
          updatedAt: row.updatedAt,
          sizeBytes: bytes.encode(row.leftText).length + bytes.encode(row.rightText).length,
        }));
    },
  };
}
