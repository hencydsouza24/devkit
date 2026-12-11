import type { CompareView } from "@/tools/json-editor/compare-options";
import type { CompareController } from "@/tools/json-editor/view/use-compare";
import { Button } from "@/ui/atoms/button/button";
import { DiffSummary } from "@/ui/molecules/diff-summary/diff-summary";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";

const VIEWS = [
  { value: "data", label: "Data" },
  { value: "text", label: "Text" },
] as const;

export interface CompareStatusProps {
  compare: CompareController;
  view: CompareView;
  onViewChange(view: CompareView): void;
}

/**
 * The view switch while compare is on, and in the Data view the summary under it, or the
 * reason it cannot run with a way to compare as text instead.
 */
export function CompareStatus({ compare, view, onViewChange }: CompareStatusProps) {
  if (!compare.enabled) return null;
  const { state } = compare;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-3">
      <SegmentedControl ariaLabel="Compare view" value={view} options={[...VIEWS]} onChange={onViewChange} />
      {view === "text" || state.status === "off" ? null : state.status === "unavailable" ? (
        <>
          <div role="status">
            <StatusBadge status="pending" label={`Compare unavailable: ${state.reason}`} />
          </div>
          <Button variant="secondary" size="sm" onClick={() => onViewChange("text")}>
            Compare as text instead
          </Button>
        </>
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
