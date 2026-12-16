import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown } from "lucide-react";

export interface FormatGroup {
  label: string;
  options: string[];
}

export interface FormatPickerProps {
  ariaLabel: string;
  value: string | null;
  groups: FormatGroup[];
  onChange(value: string): void;
  placeholder?: string;
  disabled?: boolean;
}

/** A searchable list of file extensions, grouped by kind. */
export function FormatPicker({ ariaLabel, value, groups, onChange, placeholder = "Format", disabled }: FormatPickerProps) {
  const items = groups.map((group) => ({ value: group.label, items: group.options }));
  return (
    <Combobox.Root
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next: string | null) => {
        if (next) onChange(next);
      }}
    >
      <Combobox.Trigger
        aria-label={ariaLabel}
        className="inline-flex h-7 min-w-28 items-center justify-between gap-2 rounded-control border border-rule bg-panel px-2.5 font-mono text-xs text-ink transition-colors duration-100 hover:bg-paper disabled:pointer-events-none disabled:opacity-50"
      >
        {value ? `.${value}` : <span className="text-ink-muted">{placeholder}</span>}
        <ChevronDown aria-hidden size={12} />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="end" sideOffset={4} className="z-50">
          <Combobox.Popup className="w-56 rounded-control border border-rule bg-panel text-ink shadow-lg">
            <Combobox.Input
              aria-label="Search formats"
              placeholder="Search formats"
              className="h-9 w-full border-b border-rule bg-transparent px-3 text-sm outline-none"
            />
            <Combobox.Empty className="px-3 text-sm text-ink-muted [&:not(:empty)]:py-3">No formats match</Combobox.Empty>
            <Combobox.List className="max-h-64 overflow-y-auto p-1">
              {(group: { value: string; items: string[] }) => (
                <Combobox.Group key={group.value} items={group.items}>
                  <Combobox.GroupLabel className="px-2 pb-1 pt-2 text-xs font-medium text-ink-muted">
                    {group.value}
                  </Combobox.GroupLabel>
                  <Combobox.Collection>
                    {(option: string) => (
                      <Combobox.Item
                        key={option}
                        value={option}
                        className="cursor-default rounded-control px-2 py-1 font-mono text-xs outline-none data-[highlighted]:bg-rule/60 data-[selected]:text-accent"
                      >
                        .{option}
                      </Combobox.Item>
                    )}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
