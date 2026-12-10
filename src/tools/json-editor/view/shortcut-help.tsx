import { formatShortcut, isMacPlatform } from "@/lib/shortcuts/shortcuts";
import { SHORTCUT_SPECS } from "@/tools/json-editor/view/shortcuts";

export function ShortcutHelp() {
  const isMac = isMacPlatform();
  return (
    <div
      role="region"
      aria-label="Keyboard shortcuts"
      className="mx-5 mt-2 flex flex-wrap gap-x-4 gap-y-1.5 rounded-panel border border-rule bg-panel px-4 py-2.5 text-xs text-ink-muted"
    >
      {SHORTCUT_SPECS.map((spec) => (
        <span key={spec.combo} className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[11px] text-ink">
            {formatShortcut(spec.combo, isMac)}
          </kbd>
          <span>{spec.description}</span>
        </span>
      ))}
    </div>
  );
}
