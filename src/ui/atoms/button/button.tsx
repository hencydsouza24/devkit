import { Button as BaseButton } from "@base-ui/react/button";
import type { ComponentProps } from "react";

const variants = {
  primary: "border-accent bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "border-rule bg-panel text-ink hover:bg-paper",
  ghost: "border-transparent bg-transparent text-ink hover:bg-rule/50",
  destructive: "border-error bg-error text-accent-fg hover:bg-error/90",
} as const;

const sizes = {
  md: "h-9 px-4 text-sm",
  sm: "h-7 px-2.5 text-xs",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

export interface ButtonProps extends ComponentProps<typeof BaseButton> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control border font-medium aria-pressed:border-accent aria-pressed:text-accent transition-[color,background-color,border-color,translate] duration-100 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-50 ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
