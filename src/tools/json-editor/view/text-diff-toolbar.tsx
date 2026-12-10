import type { CompareOptions } from "@/tools/json-editor/compare-options";
import { Toggle } from "@/tools/json-editor/view/workspace-toolbar";
import { Button } from "@/ui/button/button";
import { SegmentedControl } from "@/ui/segmented-control/segmented-control";

export interface TextDiffToolbarProps {
  options: CompareOptions;
  onChange(patch: Partial<CompareOptions>): void;
  /** Set when wrap cannot be used right now: shown next to the switch. */
  wrapUnavailable: string | undefined;
  copyDisabled: boolean;
  onCopyPatch(): void;
}

const LAYOUTS = [
  { value: "split", label: "Split" },
  { value: "unified", label: "Unified" },
] as const;

const PRECISIONS = [
  { value: "word", label: "Word" },
  { value: "char", label: "Character" },
] as const;

export function TextDiffToolbar({ options, onChange, wrapUnavailable, copyDisabled, onCopyPatch }: TextDiffToolbarProps) {
  const toggle = (key: "ignoreWhitespace" | "ignoreCase" | "hideUnchanged") => ({
    checked: options[key],
    disabled: false,
    onChange: (on: boolean) => onChange({ [key]: on }),
  });
  return (
    <div role="toolbar" aria-label="Text diff options" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <SegmentedControl
        ariaLabel="Diff layout"
        value={options.layout}
        options={[...LAYOUTS]}
        onChange={(layout) => onChange({ layout })}
      />
      <SegmentedControl
        ariaLabel="Highlight precision"
        value={options.precision}
        options={[...PRECISIONS]}
        onChange={(precision) => onChange({ precision })}
      />
      <Toggle label="Ignore whitespace" ariaLabel="Ignore whitespace" props={toggle("ignoreWhitespace")} />
      <Toggle label="Ignore case" ariaLabel="Ignore case" props={toggle("ignoreCase")} />
      <Toggle label="Hide unchanged" ariaLabel="Hide unchanged lines" props={toggle("hideUnchanged")} />
      <span className="inline-flex items-center gap-2">
        <Toggle
          label="Wrap"
          ariaLabel="Wrap lines"
          props={{
            checked: options.wrap && wrapUnavailable === undefined,
            disabled: wrapUnavailable !== undefined,
            onChange: (wrap) => onChange({ wrap }),
          }}
        />
        {wrapUnavailable ? <span className="text-xs text-ink-muted">{wrapUnavailable}</span> : null}
      </span>
      <Button variant="secondary" size="sm" disabled={copyDisabled} onClick={onCopyPatch}>
        Copy patch
      </Button>
    </div>
  );
}
