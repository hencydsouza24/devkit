import { MAX_MERGE_UNDO } from "@/lib/text-diff/text-diff-controller";

export { MAX_MERGE_UNDO };

export const STALE_UNDO_MESSAGE = "The text changed after the merge; nothing was restored";

/** One merge: the destination document's text before it, and the text the merge wrote. */
export interface MergeUndoEntry {
  documentId: string;
  side: "left" | "right";
  previousText: string;
  writtenText: string;
}

/** Most recent first, bounded: the oldest merge falls off. */
export function pushMergeUndo(stack: readonly MergeUndoEntry[], entry: MergeUndoEntry): MergeUndoEntry[] {
  return [entry, ...stack].slice(0, MAX_MERGE_UNDO);
}

export type UndoPlan =
  | { ok: true; entry: MergeUndoEntry; rest: MergeUndoEntry[] }
  | { ok: false; message: string; rest: MergeUndoEntry[] };

/**
 * Pops the newest merge. It may only be undone while the destination still holds the text
 * the merge wrote; otherwise restoring would discard a later edit, so that entry is refused
 * and dropped and the older ones stay.
 */
export function planUndo(
  stack: readonly MergeUndoEntry[],
  currentText: (documentId: string) => string | undefined,
): UndoPlan {
  const [entry, ...rest] = stack;
  if (!entry) return { ok: false, message: "There is no merge to undo", rest: [] };
  if (currentText(entry.documentId) !== entry.writtenText) {
    return { ok: false, message: STALE_UNDO_MESSAGE, rest };
  }
  return { ok: true, entry, rest };
}
