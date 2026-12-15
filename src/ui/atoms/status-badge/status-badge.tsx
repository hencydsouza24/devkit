import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

// Shape carries the state as well as colour: check, spinner, alert.
const states = {
  valid: { label: "Valid", color: "text-ok-fill", text: "text-ok", Icon: CircleCheck, spin: "" },
  pending: { label: "Working", color: "text-warn", text: "text-warn", Icon: LoaderCircle, spin: "motion-safe:animate-spin" },
  error: { label: "Error", color: "text-error", text: "text-error", Icon: CircleAlert, spin: "" },
} as const;

export type Status = keyof typeof states;

export interface StatusBadgeProps {
  status: Status;
  label?: string;
}

export function StatusBadge({ status, label }: StatusBadgeProps) {
  const state = states[status];
  return (
    <span className={`inline-flex items-center gap-2 font-mono text-xs ${state.text}`}>
      <state.Icon aria-hidden strokeWidth={2} className={`size-3.5 shrink-0 ${state.color} ${state.spin}`} />
      {label ?? state.label}
    </span>
  );
}
