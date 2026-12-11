import { Switch as BaseSwitch } from "@base-ui/react/switch";
import type { ComponentProps } from "react";

export function Switch({
  className = "",
  ...props
}: ComponentProps<typeof BaseSwitch.Root>) {
  return (
    <BaseSwitch.Root
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-rule bg-paper transition-colors duration-100 data-[checked]:border-accent data-[checked]:bg-accent data-[disabled]:opacity-50 ${className}`}
      {...props}
    >
      <BaseSwitch.Thumb className="ml-0.5 size-3.5 rounded-full bg-ink transition-transform duration-100 ease-out data-[checked]:translate-x-4 data-[checked]:bg-accent-fg" />
    </BaseSwitch.Root>
  );
}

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
