import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";

export interface SegmentedControlProps<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange(v: T): void;
  ariaLabel: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup
      aria-label={ariaLabel}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      className="inline-flex gap-1 rounded-control border border-rule bg-paper p-0.5"
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] border border-transparent px-2.5 text-xs font-medium text-ink transition-colors duration-100 hover:bg-rule/50 data-[checked]:border-accent data-[checked]:bg-accent data-[checked]:font-bold data-[checked]:text-accent-fg"
        >
          <Radio.Indicator
            keepMounted
            className="w-0 overflow-hidden transition-[width] duration-100 data-[checked]:w-3"
          >
            <svg
              aria-hidden
              viewBox="0 0 12 12"
              className="size-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M2.5 6.5 5 9l4.5-5.5" />
            </svg>
          </Radio.Indicator>
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
