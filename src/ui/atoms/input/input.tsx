import { Input as BaseInput } from "@base-ui/react/input";
import type { ComponentProps } from "react";

export interface InputProps extends ComponentProps<typeof BaseInput> {
  invalid?: boolean;
}

export function Input({ invalid = false, className = "", ...props }: InputProps) {
  const state = invalid
    ? "border-2 border-dashed border-error"
    : "border border-rule hover:border-dot";
  return (
    <BaseInput
      aria-invalid={invalid || undefined}
      className={`h-9 w-full rounded-control bg-panel px-3 text-sm text-ink transition-colors duration-100 disabled:opacity-50 ${state} ${className}`}
      {...props}
    />
  );
}
