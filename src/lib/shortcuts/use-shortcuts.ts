import { useEffect, useRef } from "react";
import { isMacPlatform, matchShortcut, type Binding } from "@/lib/shortcuts/shortcuts";

export function useShortcuts(bindings: readonly Binding[], isMac?: boolean): void {
  const latest = useRef(bindings);
  latest.current = bindings;

  useEffect(() => {
    const mac = isMac ?? isMacPlatform();
    function handleKeyDown(event: KeyboardEvent) {
      for (const binding of latest.current) {
        if (matchShortcut(event, binding.combo, mac)) {
          event.preventDefault();
          binding.run();
          return;
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMac]);
}
