import type { CompareController } from "@/tools/json-editor/view/use-compare";
import { DiffSummary } from "@/ui/diff-summary/diff-summary";
import { StatusBadge } from "@/ui/status-badge/status-badge";

/** The summary under the toolbar while compare is on; the reason when it cannot run. */
export function CompareStatus({ compare }: { compare: CompareController }) {
  const { state } = compare;
  if (state.status === "off") return null;
  return (
    <div className="px-5 pt-3">
      {state.status === "unavailable" ? (
        <div role="status">
          <StatusBadge status="pending" label={`Compare unavailable: ${state.reason}`} />
        </div>
      ) : (
        <DiffSummary
          counts={state.result.counts}
          approximate={state.result.approximate}
          position={compare.position}
          onPrevious={compare.previous}
          onNext={compare.next}
        />
      )}
    </div>
  );
}
