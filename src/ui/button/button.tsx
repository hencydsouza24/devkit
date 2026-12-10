import { Button as BaseButton } from "@base-ui/react/button";
import type { ComponentProps } from "react";

const variants = {
  primary: "bg-accent text-accent-fg hover:opacity-90",
  secondary: "border border-border bg-surface text-fg hover:bg-canvas",
  ghost: "text-fg hover:bg-border/50",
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
      className={`inline-flex h-9 items-center justify-center rounded-control px-4 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-fg/40 disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
