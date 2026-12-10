import { Button } from "@/ui/button/button";
import { Switch } from "@/ui/switch/switch";

export interface ToggleProps {
  checked: boolean;
  disabled: boolean;
  onChange(on: boolean): void;
}

export interface WorkspaceToolbarProps {
  libraryOpen: boolean;
  onToggleLibrary(): void;
  split: ToggleProps;
  compare: ToggleProps;
  shortcutsOpen: boolean;
  onToggleShortcuts(): void;
}

export function Toggle({ label, ariaLabel, props }: { label: string; ariaLabel: string; props: ToggleProps }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ink">
      <Switch
        aria-label={ariaLabel}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      />
      {label}
    </label>
  );
}

export function WorkspaceToolbar({
  libraryOpen,
  onToggleLibrary,
  split,
  compare,
  shortcutsOpen,
  onToggleShortcuts,
}: WorkspaceToolbarProps) {
  return (
    <div className="flex items-center gap-4 px-5 pt-3">
      <Button variant="secondary" size="sm" aria-pressed={libraryOpen} onClick={onToggleLibrary}>
        Library
      </Button>
      <Toggle label="Split" ariaLabel="Split view" props={split} />
      <Toggle label="Compare" ariaLabel="Compare" props={compare} />
      <div className="ml-auto">
        <Button variant="ghost" size="sm" aria-pressed={shortcutsOpen} onClick={onToggleShortcuts}>
          Shortcuts
        </Button>
      </div>
    </div>
  );
}
