import type { Binding } from "@/lib/shortcuts/shortcuts";

export interface ShortcutHandlers {
  newTab(): void;
  closeTab(): void;
  openFile(): void;
  save(): void;
  saveAs(): void;
  openInCompare(): void;
  focusLeft(): void;
  focusRight(): void;
  switchMode(): void;
}

export const SHORTCUT_SPECS: ReadonlyArray<{
  key: keyof ShortcutHandlers;
  combo: string;
  description: string;
}> = [
  { key: "newTab", combo: "Mod+T", description: "New tab" },
  { key: "closeTab", combo: "Mod+W", description: "Close tab" },
  { key: "openFile", combo: "Mod+O", description: "Open file" },
  { key: "save", combo: "Mod+S", description: "Save" },
  { key: "saveAs", combo: "Mod+Shift+S", description: "Save As" },
  { key: "openInCompare", combo: "Mod+D", description: "Open in Compare" },
  { key: "focusLeft", combo: "Mod+1", description: "Focus left panel" },
  { key: "focusRight", combo: "Mod+2", description: "Focus right panel" },
  { key: "switchMode", combo: "Mod+E", description: "Switch Text/Tree mode" },
];

export function createWorkspaceBindings(handlers: ShortcutHandlers): Binding[] {
  return SHORTCUT_SPECS.map((spec) => ({
    combo: spec.combo,
    description: spec.description,
    run: handlers[spec.key],
  }));
}
