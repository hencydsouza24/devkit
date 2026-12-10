import type {
  DocumentRecord,
  DocumentRepository,
  DocumentSummary,
} from "@/lib/storage/documents";
import type { RecentFilesRepository } from "@/lib/storage/recent-files";
import type { WorkspaceStateRepository } from "@/lib/storage/workspace-state";
import { byteLength } from "@/tools/json-editor/logic/content";

const UNTITLED = /^Untitled (\d+)$/;

interface Entry {
  record: DocumentRecord;
  /** Breaks ties between records touched in the same millisecond. */
  touched: number;
}

/** Same behaviour as the SQLite repository, used when the library database is unavailable. */
export function createMemoryDocumentRepository(now: () => number = Date.now): DocumentRepository {
  const entries = new Map<string, Entry>();
  let sequence = 0;

  async function nextUntitledName(): Promise<string> {
    const used = new Set<number>();
    for (const { record } of entries.values()) {
      const match = UNTITLED.exec(record.name);
      if (match?.[1]) used.add(Number(match[1]));
    }
    let next = 1;
    while (used.has(next)) next += 1;
    return `Untitled ${next}`;
  }

  return {
    nextUntitledName,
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
      sequence += 1;
      entries.set(record.id, { record, touched: sequence });
      return { ...record };
    },
    async get(id) {
      const entry = entries.get(id);
      return entry ? { ...entry.record } : null;
    },
    async update(id, patch) {
      const entry = entries.get(id);
      if (!entry) return;
      sequence += 1;
      entry.record = { ...entry.record, ...patch, updatedAt: now() };
      entry.touched = sequence;
    },
    async remove(id) {
      entries.delete(id);
    },
    async list(options) {
      const query = options?.query?.trim().toLowerCase();
      const rows = [...entries.values()].filter(
        ({ record }) => !query || record.name.toLowerCase().includes(query),
      );
      rows.sort((a, b) => b.record.updatedAt - a.record.updatedAt || b.touched - a.touched);
      return rows.map(
        ({ record }): DocumentSummary => ({
          id: record.id,
          name: record.name,
          kind: record.kind,
          updatedAt: record.updatedAt,
          sizeBytes: byteLength(record.content),
        }),
      );
    },
  };
}

export function createMemoryWorkspaceStateRepository(): WorkspaceStateRepository {
  const values = new Map<string, string>();
  return {
    async get(key) {
      return values.get(key) ?? null;
    },
    async set(key, value) {
      values.set(key, value);
    },
  };
}

export function createMemoryRecentFilesRepository(): RecentFilesRepository {
  // Insertion order is recency order: re-adding a path moves it to the end.
  const paths = new Set<string>();
  return {
    async add(path) {
      paths.delete(path);
      paths.add(path);
    },
    async list(limit = 20) {
      return [...paths].reverse().slice(0, limit);
    },
    async remove(path) {
      paths.delete(path);
    },
  };
}
