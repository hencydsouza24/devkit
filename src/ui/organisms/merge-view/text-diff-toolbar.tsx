import type { ReactNode } from "react";
import type { Precision } from "@/lib/text-diff/text-diff";
import { Button } from "@/ui/atoms/button/button";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import { LabeledSwitch } from "@/ui/molecules/labeled-switch/labeled-switch";
export type DiffLayout = "split" | "unified";

export interface TextDiffToolbarOptions {
  layout: DiffLayout;
  precision: Precision;
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  hideUnchanged: boolean;
  wrap: boolean;
}

export interface TextDiffToolbarProps {
  options: TextDiffToolbarOptions;
  onChange(patch: Partial<TextDiffToolbarOptions>): void;
  /** Set when wrap cannot be used right now: shown next to the switch. */
  wrapUnavailable: string | undefined;
  copyDisabled: boolean;
  onCopyPatch(): void;
  /** Further actions, shown after Copy patch. */
  children?: ReactNode;
}

const LAYOUTS = [
  { value: "split", label: "Split" },
  { value: "unified", label: "Unified" },
] as const;

const PRECISIONS = [
  { value: "word", label: "Word" },
  { value: "char", label: "Character" },
] as const;

export function TextDiffToolbar({
  options,
  onChange,
  wrapUnavailable,
  copyDisabled,
  onCopyPatch,
  children,
}: TextDiffToolbarProps) {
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
      <LabeledSwitch label="Ignore whitespace" ariaLabel="Ignore whitespace" {...toggle("ignoreWhitespace")} />
      <LabeledSwitch label="Ignore case" ariaLabel="Ignore case" {...toggle("ignoreCase")} />
      <LabeledSwitch label="Hide unchanged" ariaLabel="Hide unchanged lines" {...toggle("hideUnchanged")} />
      <span className="inline-flex items-center gap-2">
        <LabeledSwitch
          label="Wrap"
          ariaLabel="Wrap lines"
          checked={options.wrap && wrapUnavailable === undefined}
          disabled={wrapUnavailable !== undefined}
          onChange={(wrap) => onChange({ wrap })}
        />
        {wrapUnavailable ? <span className="text-xs text-ink-muted">{wrapUnavailable}</span> : null}
      </span>
      <span className="inline-flex gap-2">
        <Button variant="secondary" size="sm" disabled={copyDisabled} onClick={onCopyPatch}>
          Copy patch
        </Button>
        {children}
      </span>
    </div>
  );
}
