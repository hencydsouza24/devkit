export interface Autosaver {
  schedule(id: string): void;
  /** Saves one id (and waits for any save already running for it), or every pending id. */
  flush(id?: string): Promise<void>;
  /** Forgets an id without saving: drops its timer and pending marker. */
  cancel(id: string): void;
  pending(): string[];
}

export interface AutosaverDeps {
  save: (id: string) => Promise<void>;
  delayMs?: number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
  onError?: (id: string, error: unknown) => void;
  /** Called after a successful save of an id (timer-driven, retried, or flushed). */
  onSaved?: (id: string) => void;
}

type Timer = ReturnType<typeof setTimeout>;

interface Entry {
  timer: Timer | null;
  /** True while the latest edit has not been saved successfully. */
  queued: boolean;
  /** Tail of this id's save chain; saves for one id never overlap. */
  running: Promise<void> | null;
  failures: number;
}

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30_000;

function retryDelay(failures: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** (failures - 1), RETRY_MAX_MS);
}

export function createAutosaver(deps: AutosaverDeps): Autosaver {
  const delayMs = deps.delayMs ?? 1000;
  const setTimer = deps.setTimer ?? setTimeout;
  const clearTimer = deps.clearTimer ?? clearTimeout;
  const entries = new Map<string, Entry>();

  function disarm(entry: Entry): void {
    if (entry.timer != null) clearTimer(entry.timer);
    entry.timer = null;
  }

  function arm(id: string, entry: Entry, ms: number): void {
    disarm(entry);
    entry.timer = setTimer(() => {
      entry.timer = null;
      drain(id).catch((error: unknown) => deps.onError?.(id, error));
    }, ms);
  }

  async function perform(id: string, entry: Entry): Promise<void> {
    // Cancelled, or an earlier save in the chain already covered this edit.
    if (entries.get(id) !== entry || !entry.queued) return;
    entry.queued = false;
    try {
      await deps.save(id);
      entry.failures = 0;
    } catch (error) {
      entry.queued = true;
      entry.failures += 1;
      // A newer edit already has its own timer; otherwise retry with backoff.
      if (entries.get(id) === entry && entry.timer === null) {
        arm(id, entry, retryDelay(entry.failures));
      }
      throw error;
    }
    try {
      deps.onSaved?.(id);
    } catch {
      // The save succeeded; a faulty observer must not turn it into a failure.
    }
  }

  function settle(id: string, entry: Entry, run: Promise<void>): void {
    if (entry.running === run) entry.running = null;
    const idle = !entry.queued && entry.timer === null && entry.running === null;
    if (idle && entries.get(id) === entry) entries.delete(id);
  }

  function drain(id: string): Promise<void> {
    const entry = entries.get(id);
    if (!entry) return Promise.resolve();
    disarm(entry);
    const previous = entry.running ?? Promise.resolve();
    const run: Promise<void> = previous
      .catch(() => undefined)
      .then(() => perform(id, entry))
      .finally(() => settle(id, entry, run));
    entry.running = run;
    return run;
  }

  return {
    schedule(id) {
      const entry = entries.get(id) ?? { timer: null, queued: false, running: null, failures: 0 };
      entries.set(id, entry);
      entry.queued = true;
      entry.failures = 0;
      arm(id, entry, delayMs);
    },
    async flush(id) {
      const ids = id === undefined ? [...entries.keys()] : [id];
      const results = await Promise.allSettled(ids.map(drain));
      const failed = results.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    },
    cancel(id) {
      const entry = entries.get(id);
      if (!entry) return;
      disarm(entry);
      entries.delete(id);
    },
    pending() {
      return [...entries.keys()];
    },
  };
}
