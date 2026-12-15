import { desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/storage/client";
import { noteVersions, notes } from "@/lib/storage/schema";

export interface Note {
  id: string;
  name: string;
  content: string;
}

export interface NoteSummary {
  id: string;
  name: string;
  updatedAt: number;
  sizeBytes: number;
}

export interface NoteVersion {
  id: string;
  noteId: string;
  message: string;
  name: string;
  content: string;
  createdAt: number;
}

export interface NoteRepository {
  /** Keeps a copy of the note as it is now. */
  addVersion(note: Note, message: string): Promise<void>;
  /** Newest first. */
  versions(noteId: string): Promise<NoteVersion[]>;
  /** Inserts or overwrites the note with this id. */
  save(note: Note): Promise<void>;
  get(id: string): Promise<Note | null>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Newest first. */
  list(): Promise<NoteSummary[]>;
}

export function createNoteRepository(db: Db, now: () => number = Date.now): NoteRepository {
  return {
    async save({ id, name, content }) {
      const row = { name, content, updatedAt: now() };
      await db.insert(notes).values({ id, ...row }).onConflictDoUpdate({ target: notes.id, set: row });
    },
    async get(id) {
      const [row] = await db
        .select({ id: notes.id, name: notes.name, content: notes.content })
        .from(notes)
        .where(eq(notes.id, id));
      return row ?? null;
    },
    async rename(id, name) {
      await db.update(notes).set({ name, updatedAt: now() }).where(eq(notes.id, id));
    },
    async remove(id) {
      await db.delete(noteVersions).where(eq(noteVersions.noteId, id));
      await db.delete(notes).where(eq(notes.id, id));
    },
    async addVersion({ id: noteId, name, content }, message) {
      const row = { id: crypto.randomUUID(), noteId, message, name, content, createdAt: now() };
      await db.insert(noteVersions).values(row);
    },
    async versions(noteId) {
      return db
        .select()
        .from(noteVersions)
        .where(eq(noteVersions.noteId, noteId))
        .orderBy(desc(noteVersions.createdAt));
    },
    async list() {
      return db
        .select({
          id: notes.id,
          name: notes.name,
          updatedAt: notes.updatedAt,
          sizeBytes: sql<number>`length(CAST(${notes.content} AS BLOB))`,
        })
        .from(notes)
        .orderBy(desc(notes.updatedAt));
    },
  };
}

/** Stand-in when the database is unavailable: notes last until the app quits. */
export function createMemoryNoteRepository(now: () => number = Date.now): NoteRepository {
  const rows = new Map<string, Note & { updatedAt: number }>();
  const bytes = new TextEncoder();
  let history: NoteVersion[] = [];
  return {
    async addVersion({ id: noteId, name, content }, message) {
      history.unshift({ id: crypto.randomUUID(), noteId, message, name, content, createdAt: now() });
    },
    async versions(noteId) {
      return history.filter((version) => version.noteId === noteId);
    },
    async save(note) {
      rows.set(note.id, { ...note, updatedAt: now() });
    },
    async get(id) {
      const row = rows.get(id);
      return row ? { id: row.id, name: row.name, content: row.content } : null;
    },
    async rename(id, name) {
      const row = rows.get(id);
      if (row) rows.set(id, { ...row, name, updatedAt: now() });
    },
    async remove(id) {
      history = history.filter((version) => version.noteId !== id);
      rows.delete(id);
    },
    async list() {
      return [...rows.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((row) => ({
          id: row.id,
          name: row.name,
          updatedAt: row.updatedAt,
          sizeBytes: bytes.encode(row.content).length,
        }));
    },
  };
}
