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
  /** Absent with no document open. */
  onOpenInCompare?: () => void;
  shortcutsOpen: boolean;
  onToggleShortcuts(): void;
}

export function WorkspaceToolbar({
  libraryOpen,
  onToggleLibrary,
  split,
  onOpenInCompare,
  shortcutsOpen,
  onToggleShortcuts,
}: WorkspaceToolbarProps) {
  return (
    <div className="flex items-center gap-4 px-5 pt-3">
      <Button variant="secondary" size="sm" aria-pressed={libraryOpen} onClick={onToggleLibrary}>
        Library
      </Button>
      <LabeledSwitch label="Split" ariaLabel="Split view" {...split} />
      <Button variant="secondary" size="sm" disabled={!onOpenInCompare} onClick={onOpenInCompare}>
        Open in Compare
      </Button>
      <div className="ml-auto">
        <Button variant="ghost" size="sm" aria-pressed={shortcutsOpen} onClick={onToggleShortcuts}>
          Shortcuts
        </Button>
      </div>
    </div>
  );
}
