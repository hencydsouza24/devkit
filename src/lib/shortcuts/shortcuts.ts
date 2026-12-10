export interface Binding {
  combo: string;
  description: string;
  run(): void;
}

export type ShortcutEvent = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
>;

interface ParsedCombo {
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
}

function parseCombo(combo: string, isMac: boolean): ParsedCombo | null {
  const parts = combo
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) return null;

  const key = parts[parts.length - 1]!;
  let meta = false;
  let ctrl = false;
  let alt = false;
  let shift = false;

  for (let i = 0; i < parts.length - 1; i++) {
    const mod = parts[i]!.toLowerCase();
    if (mod === "mod") {
      if (isMac) meta = true;
      else ctrl = true;
    } else if (mod === "meta" || mod === "cmd") {
      meta = true;
    } else if (mod === "ctrl" || mod === "control") {
      ctrl = true;
    } else if (mod === "alt" || mod === "option") {
      alt = true;
    } else if (mod === "shift") {
      shift = true;
    } else {
      return null;
    }
  }

  return { meta, ctrl, alt, shift, key };
}

export function matchShortcut(event: ShortcutEvent, combo: string, isMac: boolean): boolean {
  const parsed = parseCombo(combo, isMac);
  if (!parsed) return false;
  return (
    event.metaKey === parsed.meta &&
    event.ctrlKey === parsed.ctrl &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift &&
    event.key.toLowerCase() === parsed.key.toLowerCase()
  );
}

const KEY_LABELS: Record<string, string> = {
  arrowdown: "↓",
  arrowup: "↑",
  arrowleft: "←",
  arrowright: "→",
};

export function formatShortcut(combo: string, isMac: boolean): string {
  const parts = combo.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return combo;
  const key = parts[parts.length - 1]!;
  const keyLabel = KEY_LABELS[key.toLowerCase()] ?? key.toUpperCase();
  const mods = parts.slice(0, -1).map((mod) => {
    const lower = mod.toLowerCase();
    if (lower === "mod") return isMac ? "⌘" : "Ctrl";
    if (lower === "shift") return isMac ? "⇧" : "Shift";
    if (lower === "alt" || lower === "option") return isMac ? "⌥" : "Alt";
    if (lower === "ctrl" || lower === "control") return isMac ? "⌃" : "Ctrl";
    if (lower === "meta" || lower === "cmd") return isMac ? "⌘" : "Meta";
    return mod;
  });
  return isMac ? `${mods.join("")}${keyLabel}` : [...mods, keyLabel].join("+");
}
