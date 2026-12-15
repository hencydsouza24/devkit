import { createTauriDb } from "@/lib/storage/client";
import { createMemoryNoteRepository, createNoteRepository, type NoteRepository } from "@/lib/storage/notes";

export interface NoteLibrary {
  repository: NoteRepository;
  /** False when notes only last until the app quits. */
  persistent: boolean;
}

export const NOTES_QUERY_KEY = ["notes"] as const;

let shared: Promise<NoteLibrary> | undefined;

export function getNoteLibrary(): Promise<NoteLibrary> {
  shared ??= createTauriDb().then(
    (db) => ({ repository: createNoteRepository(db), persistent: true }),
    (error: unknown) => {
      console.error("devkit notes tool:", error);
      return { repository: createMemoryNoteRepository(), persistent: false };
    },
  );
  return shared;
}
