import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";
import type { StatusItem } from "./status-store";

export interface StatusStripProps {
  items: readonly StatusItem[];
}

export function StatusStrip({ items }: StatusStripProps) {
  return (
    <footer className="flex h-8 shrink-0 items-center gap-5 border-t border-rule px-7 font-mono text-xs">
      <div role="status" className="flex items-center gap-5">
        {items.map((item) =>
          item.status ? (
            <StatusBadge key={item.id} status={item.status} label={item.label} />
          ) : (
            <span key={item.id}>{item.label}</span>
          ),
        )}
      </div>
      <span className="ml-auto text-ink-muted">Local only · works offline</span>
    </footer>
  );
}
