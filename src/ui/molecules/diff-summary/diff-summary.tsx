import { CircleDot, CircleMinus, CirclePlus } from "lucide-react";
import { Button } from "@/ui/atoms/button/button";

export interface DiffSummaryProps {
  counts: { added: number; removed: number; changed: number };
  approximate: boolean;
  position: { index: number; total: number } | null;
  onPrevious(): void;
  onNext(): void;
}

// Icon shape carries the kind as well as colour: plus, minus, dot.
const KINDS = [
  { key: "added", label: "added", Icon: CirclePlus, text: "text-ok" },
  { key: "removed", label: "removed", Icon: CircleMinus, text: "text-error" },
  { key: "changed", label: "changed", Icon: CircleDot, text: "text-warn" },
] as const;

export function DiffSummary({ counts, approximate, position, onPrevious, onNext }: DiffSummaryProps) {
  const total = counts.added + counts.removed + counts.changed;
  return (
    <div role="group" aria-label="Differences" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {total === 0 ? (
        <span className="font-medium text-ink">No differences</span>
      ) : (
        <>
          <ul className="flex items-center gap-3 font-mono text-xs">
            {KINDS.map(({ key, label, Icon, text }) => (
              <li key={key} className={`inline-flex items-center gap-2 ${text}`}>
                <Icon aria-hidden size={14} />
                {counts[key]} {label}
              </li>
            ))}
          </ul>
          <span aria-live="polite" className="font-mono text-xs text-ink-muted">
            {position ? `${position.index + 1} of ${position.total}` : `${total} in total`}
          </span>
        </>
      )}
      {approximate ? (
        <span className="text-xs text-ink-muted">
          Approximate: large arrays were matched by position, so counts may differ from a full diff
        </span>
      ) : null}
      <span className="inline-flex gap-2">
        <Button variant="secondary" size="sm" aria-label="Previous difference" disabled={total === 0} onClick={onPrevious}>
          Previous
        </Button>
        <Button variant="secondary" size="sm" aria-label="Next difference" disabled={total === 0} onClick={onNext}>
          Next
        </Button>
      </span>
    </div>
  );
}
