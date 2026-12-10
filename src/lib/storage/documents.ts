import { desc, eq, like, sql } from "drizzle-orm";
import type { Db } from "@/lib/storage/client";
import { documents } from "@/lib/storage/schema";

export type DocKind = "scratch" | "library" | "file";

export interface DocumentRecord {
  id: string;
  name: string;
  content: string;
  kind: DocKind;
  sourcePath: string | null;
  baseHash: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DocumentSummary {
  id: string;
  name: string;
  kind: DocKind;
  updatedAt: number;
  sizeBytes: number;
}

export interface DocumentRepository {
  create(input: {
    name?: string;
    content?: string;
    kind: DocKind;
    sourcePath?: string;
    baseHash?: string;
  }): Promise<DocumentRecord>;
  get(id: string): Promise<DocumentRecord | null>;
  update(
    id: string,
    patch: Partial<
      Pick<
        DocumentRecord,
        "name" | "content" | "kind" | "sourcePath" | "baseHash"
      >
    >,
  ): Promise<void>;
  remove(id: string): Promise<void>;
  list(options?: { query?: string }): Promise<DocumentSummary[]>;
  nextUntitledName(): Promise<string>;
}

const UNTITLED = /^Untitled (\d+)$/;

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function createDocumentRepository(
  db: Db,
  now: () => number = Date.now,
): DocumentRepository {
  async function nextUntitledName(): Promise<string> {
    const rows = await db
      .select({ name: documents.name })
      .from(documents)
      .where(like(documents.name, "Untitled %"));
    const used = new Set<number>();
    for (const { name } of rows) {
      const match = UNTITLED.exec(name);
      if (match?.[1]) used.add(Number(match[1]));
    }
    let next = 1;
    while (used.has(next)) next += 1;
    return `Untitled ${next}`;
  }

  async function get(id: string): Promise<DocumentRecord | null> {
    const [row] = await db.select().from(documents).where(eq(documents.id, id));
    return row ?? null;
  }

  return {
    nextUntitledName,
    get,
    async create(input) {
      const timestamp = now();
      const record: DocumentRecord = {
        id: crypto.randomUUID(),
        name: input.name ?? (await nextUntitledName()),
        content: input.content ?? "",
        kind: input.kind,
        sourcePath: input.sourcePath ?? null,
        baseHash: input.baseHash ?? null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await db.insert(documents).values(record);
      return record;
    },
    async update(id, patch) {
      await db
        .update(documents)
        .set({ ...patch, updatedAt: now() })
        .where(eq(documents.id, id));
    },
    async remove(id) {
      await db.delete(documents).where(eq(documents.id, id));
    },
    async list(options) {
      const query = options?.query?.trim();
      const rows = await db
        .select({
          id: documents.id,
          name: documents.name,
          kind: documents.kind,
          updatedAt: documents.updatedAt,
          sizeBytes: sql<number>`length(CAST(${documents.content} AS BLOB))`,
        })
        .from(documents)
        .where(
          query
            ? sql`${documents.name} LIKE ${`%${escapeLike(query)}%`} ESCAPE '\\'`
            : undefined,
        )
        .orderBy(desc(documents.updatedAt), desc(documents.createdAt));
      return rows;
    },
  };
}
