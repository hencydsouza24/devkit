import type { Note } from "@/lib/storage/notes";
import { createTrailingTimer } from "@/lib/use-debounced-value";

export type SaveStatus = "saved" | "saving" | "failed";

/** Debounced, ordered writes. A failed note stays pending so the next flush retries it. */
export function createAutosaver(
  write: (note: Note) => Promise<void>,
  delayMs: number,
  onStatus: (status: SaveStatus) => void,
) {
  let pending: Note | null = null;
  let chain: Promise<void> = Promise.resolve();
  const timer = createTrailingTimer(delayMs, () => void flush().catch(() => {}));

  function flush(): Promise<void> {
    timer.cancel();
    const note = pending;
    pending = null;
    if (!note) return chain;
    chain = chain
      .catch(() => {})
      .then(() => write(note))
      .then(
        () => {
          if (!pending) onStatus("saved");
        },
        (error: unknown) => {
          pending ??= note;
          onStatus("failed");
          console.error("devkit notes save:", error);
          throw error;
        },
      );
    return chain;
  }

  return {
    change(note: Note) {
      // Another note's unsaved edit must not be replaced.
      if (pending && pending.id !== note.id) void flush().catch(() => {});
      pending = note;
      onStatus("saving");
      timer.schedule();
    },
    flush,
    /** Drops unsaved edits and waits out any write, so a delete cannot be undone by one. */
    async discard(id: string) {
      if (pending?.id === id) {
        pending = null;
        timer.cancel();
      }
      await chain.catch(() => {});
    },
  };
}
