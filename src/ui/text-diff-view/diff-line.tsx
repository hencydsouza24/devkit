import type { Chunk } from "@/tools/json-editor/logic/text-diff";
import { MAX_CELL_CHARS, TAB_SIZE, clipChunks, type ViewLine } from "./diff-lines";

export type MergeDirection = "toLeft" | "toRight";

// Tall enough for a 24 px merge button; the text (20 px line height) is centred in it.
export const ROW_HEIGHT = 24;

const SPLIT_GRID = "grid-cols-[3.5rem_1.25rem_minmax(0,1fr)_4.5rem_3.5rem_1.25rem_minmax(0,1fr)]";
const UNIFIED_GRID = "grid-cols-[4.5rem_3.5rem_3.5rem_1.25rem_minmax(0,1fr)]";

// Shape carries the kind as in the editor highlights: removed is dashed and struck through,
// added is solid and underlined, so colour is never the only signal.
const CHUNK_CLASSES: Record<Chunk["type"], string> = {
  equal: "",
  remove: "bg-error/15 line-through decoration-error",
  insert: "bg-ok-fill/20 underline decoration-ok decoration-2 underline-offset-2",
};

const SIDE_CLASSES = {
  equal: "",
  remove: "border-l-2 border-dashed border-error bg-error/10",
  insert: "border-l-2 border-solid border-ok-fill bg-ok-fill/10",
} as const;

const MARKERS = { equal: "", remove: "-", insert: "+" } as const;
const MARKER_CLASSES = { equal: "", remove: "text-error", insert: "text-ok" } as const;

type Side = keyof typeof SIDE_CLASSES;

function Content({ chunks, wrap }: { chunks: Chunk[]; wrap: boolean }) {
  const { chunks: shown, hidden } = clipChunks(chunks, MAX_CELL_CHARS);
  let at = 0;
  const parts = shown.map((chunk) => {
    const key = at;
    at += chunk.value.length;
    return (
      <span key={key} className={CHUNK_CLASSES[chunk.type]}>
        {chunk.value}
      </span>
    );
  });
  return (
    <span
      style={{ tabSize: TAB_SIZE }}
      className={`block min-w-0 px-2 ${wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"}`}
    >
      {parts}
      {hidden > 0 ? (
        <span className="text-ink-muted"> … {hidden.toLocaleString("en-US")} more characters not shown</span>
      ) : null}
    </span>
  );
}

function LineNumber({ value }: { value: number | undefined }) {
  return (
    <span className="select-none pr-2 text-right text-ink-muted">
      {value}
    </span>
  );
}

function Marker({ side }: { side: Side }) {
  return <span className={`select-none text-center font-medium ${MARKER_CLASSES[side]}`}>{MARKERS[side]}</span>;
}

interface MergeProps {
  hunkId: number;
  disabledReason: string | undefined;
  reasonId: string;
  onMerge(hunkId: number, direction: MergeDirection): void;
}

function MergeButtons({ hunkId, disabledReason, reasonId, onMerge }: MergeProps) {
  const disabled = disabledReason !== undefined;
  const buttons = [
    { direction: "toLeft", label: "Copy change to left", arrow: "←" },
    { direction: "toRight", label: "Copy change to right", arrow: "→" },
  ] as const;
  return (
    <span className="flex items-center justify-center gap-2">
      {buttons.map(({ direction, label, arrow }) => (
        <button
          key={direction}
          type="button"
          aria-label={label}
          aria-disabled={disabled || undefined}
          aria-describedby={disabled ? reasonId : undefined}
          title={disabledReason ?? label}
          onClick={() => {
            if (!disabled) onMerge(hunkId, direction);
          }}
          className={`size-6 rounded-control border border-rule bg-panel text-xs leading-none text-ink ${
            disabled ? "cursor-not-allowed border-dashed opacity-50" : "cursor-pointer hover:bg-paper"
          }`}
        >
          <span aria-hidden>{arrow}</span>
        </button>
      ))}
    </span>
  );
}

type MergeBindings = Omit<MergeProps, "hunkId">;

function CollapsedLine({ line, onExpand }: { line: Extract<ViewLine, { kind: "collapsed" }>; onExpand(firstRowIndex: number): void }) {
  return (
    <button
      type="button"
      onClick={() => onExpand(line.firstRowIndex)}
      className="flex h-full w-full cursor-pointer items-center gap-2 border-y border-dashed border-rule bg-paper px-3 text-left text-xs text-ink-muted hover:text-ink"
    >
      <span aria-hidden>⋯</span>
      {line.count} unchanged {line.count === 1 ? "line" : "lines"}
    </button>
  );
}

type SplitViewLine = Extract<ViewLine, { kind: "split" }>;

function SplitLine({ line, wrap, merge }: { line: SplitViewLine; wrap: boolean; merge: MergeBindings }) {
  const { row } = line;
  const leftSide: Side = row.left && row.kind !== "equal" ? "remove" : "equal";
  const rightSide: Side = row.right && row.kind !== "equal" ? "insert" : "equal";
  return (
    <div className={`grid min-h-full ${wrap ? "items-start" : "items-center"} ${SPLIT_GRID}`}>
      <LineNumber value={row.left?.line} />
      <Marker side={leftSide} />
      <div data-cell="left" className={`h-full min-w-0 overflow-hidden ${row.left ? SIDE_CLASSES[leftSide] : "bg-paper"}`}>
        {row.left ? <Content chunks={row.left.chunks} wrap={wrap} /> : null}
      </div>
      <div>{line.firstOfHunk && row.hunkId !== null ? <MergeButtons hunkId={row.hunkId} {...merge} /> : null}</div>
      <LineNumber value={row.right?.line} />
      <Marker side={rightSide} />
      <div data-cell="right" className={`h-full min-w-0 overflow-hidden ${row.right ? SIDE_CLASSES[rightSide] : "bg-paper"}`}>
        {row.right ? <Content chunks={row.right.chunks} wrap={wrap} /> : null}
      </div>
    </div>
  );
}

type UnifiedViewLine = Extract<ViewLine, { kind: "unified" }>;

function UnifiedLine({ line, wrap, merge }: { line: UnifiedViewLine; wrap: boolean; merge: MergeBindings }) {
  return (
    <div className={`grid min-h-full ${wrap ? "items-start" : "items-center"} ${UNIFIED_GRID}`}>
      <div>{line.firstOfHunk && line.hunkId !== null ? <MergeButtons hunkId={line.hunkId} {...merge} /> : null}</div>
      <LineNumber value={line.leftLine ?? undefined} />
      <LineNumber value={line.rightLine ?? undefined} />
      <Marker side={line.side} />
      <div data-cell="content" className={`h-full min-w-0 overflow-hidden ${SIDE_CLASSES[line.side]}`}>
        <Content chunks={line.chunks} wrap={wrap} />
      </div>
    </div>
  );
}

export interface DiffLineProps extends MergeBindings {
  line: ViewLine;
  wrap: boolean;
  onExpandCollapsed(firstRowIndex: number): void;
}

export function DiffLine({ line, wrap, onExpandCollapsed, ...merge }: DiffLineProps) {
  if (line.kind === "collapsed") return <CollapsedLine line={line} onExpand={onExpandCollapsed} />;
  if (line.kind === "split") return <SplitLine line={line} wrap={wrap} merge={merge} />;
  return <UnifiedLine line={line} wrap={wrap} merge={merge} />;
}
