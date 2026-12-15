// Shape carries the state as well as colour: solid dot, dashed ring, ring around a dot.
const states = {
  valid: {
    label: "Valid",
    color: "text-ok-fill",
    text: "text-ok",
    mark: <circle cx="6" cy="6" r="5" fill="currentColor" />,
  },
  pending: {
    label: "Working",
    color: "text-warn",
    text: "text-warn",
    mark: (
      <circle cx="6" cy="6" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3.34 2.67" />
    ),
  },
  error: {
    label: "Error",
    color: "text-error",
    text: "text-error",
    mark: (
      <>
        <circle cx="6" cy="6" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="6" cy="6" r="2" fill="currentColor" />
      </>
    ),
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
      <svg aria-hidden viewBox="0 0 12 12" className={`size-3 shrink-0 ${state.color}`}>
        {state.mark}
      </svg>
      {label ?? state.label}
    </span>
  );
}
