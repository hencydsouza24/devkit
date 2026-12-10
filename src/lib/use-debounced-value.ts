import { useEffect, useState } from "react";

/**
 * Trails `value` by `delayMs` after its last change. A new `resetKey` (another document, say)
 * returns the live value at once, so a stale value never shows against the new key.
 */
export function useDebouncedValue<T>(value: T, delayMs: number, resetKey: string): T {
  const [settled, setSettled] = useState({ value, resetKey });
  useEffect(() => {
    const timer = setTimeout(() => setSettled({ value, resetKey }), delayMs);
    return () => clearTimeout(timer);
  }, [value, resetKey, delayMs]);
  return settled.resetKey === resetKey ? settled.value : value;
}
