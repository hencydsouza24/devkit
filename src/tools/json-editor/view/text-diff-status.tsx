import type { TextDiffController } from "@/tools/json-editor/view/use-text-diff";
import { DiffSummary } from "@/ui/molecules/diff-summary/diff-summary";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";

/** Working states and approximations, as text plus the dashed "working" shape. */
function Notes({ notes }: { notes: (string | null)[] }) {
  return notes.map((note) =>
    note === null ? null : (
      <div key={note} role="status">
        <StatusBadge status="pending" label={note} />
      </div>
    ),
  );
}

/** The summary with next/previous, then what is working or approximate, as text plus shape. */
export function TextDiffStatus({
  diff,
  position,
  onPrevious,
  onNext,
}: {
  diff: TextDiffController;
  position: { index: number; total: number } | null;
  onPrevious(): void;
  onNext(): void;
}) {
  const { state, pending } = diff;
  const ready = state.status === "ready" ? state : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {ready ? (
        <DiffSummary
          counts={ready.result.counts}
          approximate={false}
          position={position}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      ) : null}
      {state.status === "unavailable" ? <Notes notes={[`Text compare unavailable: ${state.reason}`]} /> : null}
      <Notes
        notes={[
          pending ? "Comparing…" : null,
          ready?.result.lineDiffApproximate ? "Large change: shown as one block; counts are approximate" : null,
          ready?.result.inlineApproximate ? "Very long lines: whole-line highlighting" : null,
        ]}
      />
    </div>
  );
}
