export interface Autosaver {
  schedule(id: string): void;
  flush(): Promise<void>;
  pending(): string[];
}

export interface AutosaverDeps {
  save: (id: string) => Promise<void>;
  delayMs?: number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
  onError?: (id: string, error: unknown) => void;
}

type Timer = ReturnType<typeof setTimeout>;

export function createAutosaver(deps: AutosaverDeps): Autosaver {
  const delayMs = deps.delayMs ?? 1000;
  const setTimer = deps.setTimer ?? setTimeout;
  const clearTimer = deps.clearTimer ?? clearTimeout;
  // An id stays here until a save for it succeeds. `null` means no timer is armed.
  const entries = new Map<string, Timer | null>();

  function disarm(id: string): void {
    const timer = entries.get(id);
    if (timer != null) clearTimer(timer);
    entries.set(id, null);
  }

  async function run(id: string): Promise<void> {
    disarm(id);
    await deps.save(id);
    // An edit that arrived during the save re-armed a timer; keep it pending.
    if (entries.get(id) === null) entries.delete(id);
  }

  return {
    schedule(id) {
      const existing = entries.get(id);
      if (existing != null) clearTimer(existing);
      const timer = setTimer(() => {
        run(id).catch((error: unknown) => deps.onError?.(id, error));
      }, delayMs);
      entries.set(id, timer);
    },
    async flush() {
      const results = await Promise.allSettled([...entries.keys()].map(run));
      const failed = results.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    },
    pending() {
      return [...entries.keys()];
    },
  };
}
