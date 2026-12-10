import { useEffect, useState } from "react";

export interface Debounced<T> {
  value: T;
  /** True while a newer value is waiting out the delay. */
  pending: boolean;
}

interface Settled<T> {
  value: T;
  resetKey: string;
}

/** What a reader sees: the settled value, or the live one for a new `resetKey`. */
export function readDebounced<T>(settled: Settled<T>, live: T, resetKey: string): Debounced<T> {
  if (settled.resetKey !== resetKey) return { value: live, pending: false };
  return { value: settled.value, pending: !Object.is(settled.value, live) };
}

/** Runs `fire` once, `delayMs` after the last `schedule`. */
export function createTrailingTimer(delayMs: number, fire: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(fire, delayMs);
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}

/**
 * Trails `value` by `delayMs` after its last change. A new `resetKey` (another document, say)
 * returns the live value at once, so a stale value never shows against the new key.
 */
export function useDebouncedValue<T>(value: T, delayMs: number, resetKey: string): Debounced<T> {
  const [settled, setSettled] = useState<Settled<T>>({ value, resetKey });
  // Adopt a new key at once: otherwise edits made before the first timer fires would not count as pending.
  if (settled.resetKey !== resetKey) setSettled({ value, resetKey });
  useEffect(() => {
    const timer = createTrailingTimer(delayMs, () =>
      setSettled((prev) => (Object.is(prev.value, value) && prev.resetKey === resetKey ? prev : { value, resetKey })),
    );
    timer.schedule();
    return timer.cancel;
  }, [value, resetKey, delayMs]);
  return readDebounced(settled, value, resetKey);
}
