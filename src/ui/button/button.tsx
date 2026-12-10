import { Button as BaseButton } from "@base-ui/react/button";
import type { ComponentProps } from "react";

const variants = {
  primary: "border-accent bg-accent text-accent-fg hover:bg-rail-hover",
  secondary: "border-rule bg-panel text-ink hover:bg-paper",
  ghost: "border-transparent bg-transparent text-ink hover:bg-rule/50",
} as const;

export type ButtonVariant = keyof typeof variants;

export interface ButtonProps extends ComponentProps<typeof BaseButton> {
  variant?: ButtonVariant;
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-control border px-4 text-sm font-medium transition-colors duration-100 ease-out disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
