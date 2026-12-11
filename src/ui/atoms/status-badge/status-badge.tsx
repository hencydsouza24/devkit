const states = {
  valid: {
    label: "Valid",
    mark: "bg-ok-fill",
    text: "text-ok",
  },
  pending: {
    label: "Working",
    mark: "border-2 border-dashed border-warn bg-transparent",
    text: "text-warn",
  },
  error: {
    label: "Error",
    mark: "border-2 border-double border-error bg-transparent",
    text: "text-error",
  },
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
      <span aria-hidden className={`size-2.5 rounded-full ${state.mark}`} />
      {label ?? state.label}
    </span>
  );
}
