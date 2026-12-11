import { Switch } from "@/ui/atoms/switch/switch";

export interface LabeledSwitchProps {
  label: string;
  ariaLabel: string;
  checked: boolean;
  disabled?: boolean;
  onChange(on: boolean): void;
}

export function LabeledSwitch({
  label,
  ariaLabel,
  checked,
  disabled = false,
  onChange,
}: LabeledSwitchProps) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ink">
      <Switch
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
      {label}
    </label>
  );
}
