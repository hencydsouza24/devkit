import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffectEvent, useId, useEffect, useMemo, useRef } from "react";
import type { CollapsedRow, DiffRow } from "@/tools/json-editor/logic/text-diff";
import { DiffLine, ROW_HEIGHT, type MergeDirection } from "./diff-line";
import { lineHunkId, maxLineChars, toViewLines, type DiffLayout } from "./diff-lines";

export interface TextDiffViewProps {
  rows: (DiffRow | CollapsedRow)[];
  layout: DiffLayout;
  wrap: boolean;
  activeHunkId: number | null;
  onMerge(hunkId: number, direction: MergeDirection): void;
  onExpandCollapsed(firstRowIndex: number): void;
  ariaLabel: string;
  /** While set the merge arrows are disabled and this says why. */
  mergeDisabledReason?: string;
}

const OVERSCAN = 12;
// Line numbers, markers and the merge gutter around the content, in rem; the rest is content.
const CHROME_REM = { split: 17, unified: 13 } as const;

export function TextDiffView({
  rows,
  layout,
  wrap,
  activeHunkId,
  onMerge,
  onExpandCollapsed,
  ariaLabel,
  mergeDisabledReason,
}: TextDiffViewProps) {
  const reasonId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const lines = useMemo(() => toViewLines(rows, layout), [rows, layout]);
  const widest = useMemo(() => maxLineChars(lines), [lines]);
  const virtualizer = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    enabled: !wrap,
  });

  const revealHunk = useEffectEvent((hunkId: number) => {
    const index = lines.findIndex((line) => lineHunkId(line) === hunkId);
    if (index < 0) return;
    if (wrap) {
      list.current?.querySelector(`[data-line-index="${index}"]`)?.scrollIntoView({ block: "center" });
    } else {
      virtualizer.scrollToIndex(index, { align: "center" });
    }
  });
  useEffect(() => {
    if (activeHunkId !== null) revealHunk(activeHunkId);
  }, [activeHunkId]);

  const drawn = wrap
    ? lines.map((line, index) => ({ line, index, start: 0 }))
    : virtualizer.getVirtualItems().flatMap((item) => {
        const line = lines[item.index];
        return line ? [{ line, index: item.index, start: item.start }] : [];
      });
  const width = wrap
    ? undefined
    : `calc(${layout === "split" ? 2 * widest : widest}ch + ${CHROME_REM[layout]}rem)`;

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={ariaLabel}
      tabIndex={0}
      className="min-h-0 min-w-0 flex-1 overflow-auto rounded-panel border border-rule bg-panel"
    >
      {mergeDisabledReason ? (
        <span id={reasonId} className="sr-only">
          {mergeDisabledReason}
        </span>
      ) : null}
      <ul
        ref={list}
        className="relative m-0 min-w-full list-none p-0 font-mono text-sm leading-5 text-ink"
        style={wrap ? undefined : { height: virtualizer.getTotalSize(), width }}
      >
        {drawn.map(({ line, index, start }) => {
          const hunkId = lineHunkId(line);
          const active = hunkId !== null && hunkId === activeHunkId;
          return (
            <li
              key={line.key}
              data-line-index={index}
              aria-current={active ? "true" : undefined}
              className={`border-l-4 ${active ? "border-accent" : "border-transparent"} ${wrap ? "" : "absolute left-0 top-0 w-full"}`}
              style={wrap ? undefined : { height: ROW_HEIGHT, transform: `translateY(${start}px)` }}
            >
              <DiffLine
                line={line}
                wrap={wrap}
                disabledReason={mergeDisabledReason}
                reasonId={reasonId}
                onMerge={onMerge}
                onExpandCollapsed={onExpandCollapsed}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
