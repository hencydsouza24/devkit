import { createTauriDb } from "@/lib/storage/client";
import {
  createCompareRepository,
  createMemoryCompareRepository,
  type CompareRepository,
} from "@/lib/storage/compares";

export interface CompareLibrary {
  repository: CompareRepository;
  /** False when saves only last until the app quits. */
  persistent: boolean;
}

export const SAVED_QUERY_KEY = ["compares"] as const;

let shared: Promise<CompareLibrary> | undefined;

export function getCompareLibrary(): Promise<CompareLibrary> {
  shared ??= createTauriDb().then(
    (db) => ({ repository: createCompareRepository(db), persistent: true }),
    (error: unknown) => {
      console.error("devkit compare tool:", error);
      return { repository: createMemoryCompareRepository(), persistent: false };
    },
  );
  return shared;
}
