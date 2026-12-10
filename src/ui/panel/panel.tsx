import type { ReactNode } from "react";

export interface PanelProps {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({ title, meta, children, className = "" }: PanelProps) {
  return (
    <section
      className={`dot-grid flex min-h-0 flex-col overflow-hidden rounded-panel border border-rule ${className}`}
    >
      <header className="flex items-center justify-between border-b border-rule bg-paper px-4 py-2.5 text-xs font-bold tracking-wider text-ink">
        <h2 className="text-xs font-bold tracking-wider">{title}</h2>
        {meta ? <span className="font-mono font-normal text-ink-muted">{meta}</span> : null}
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}
