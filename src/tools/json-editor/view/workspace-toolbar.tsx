import { Button } from "@/ui/atoms/button/button";
import { LabeledSwitch } from "@/ui/molecules/labeled-switch/labeled-switch";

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
      <LabeledSwitch label="Split" ariaLabel="Split view" {...split} />
      <LabeledSwitch label="Compare" ariaLabel="Compare" {...compare} />
      <div className="ml-auto">
        <Button variant="ghost" size="sm" aria-pressed={shortcutsOpen} onClick={onToggleShortcuts}>
          Shortcuts
        </Button>
      </div>
    </div>
  );
}
