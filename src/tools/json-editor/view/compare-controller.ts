import {
  compare,
  diffIndex,
  type DiffEntry,
  type DiffKind,
  type DiffResult,
} from "@/tools/json-editor/logic/compare";
import { byteLength, checkSize, parseJson } from "@/tools/json-editor/logic/content";

export type CompareState =
  | { status: "off" }
  | { status: "unavailable"; reason: string }
  | {
      status: "ready";
      result: DiffResult;
      leftIndex: ReturnType<typeof diffIndex>;
      rightIndex: ReturnType<typeof diffIndex>;
    };

export interface CompareInput {
  enabled: boolean;
  leftText: string;
  rightText: string;
}

type Side = "Left" | "Right";

function parseSide(side: Side, text: string): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (text.trim() === "") return { ok: false, reason: `${side} side is empty` };
  const size = checkSize(byteLength(text), "compare");
  if (!size.allowed) return { ok: false, reason: `${side} side: ${size.reason}` };
  const parsed = parseJson(text);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: `${side} side is not valid JSON (line ${parsed.line}, column ${parsed.column})`,
    };
  }
  return { ok: true, value: parsed.value };
}

export function deriveCompareState({ enabled, leftText, rightText }: CompareInput): CompareState {
  if (!enabled) return { status: "off" };
  const left = parseSide("Left", leftText);
  if (!left.ok) return { status: "unavailable", reason: left.reason };
  const right = parseSide("Right", rightText);
  if (!right.ok) return { status: "unavailable", reason: right.reason };
  const result = compare(left.value, right.value);
  return {
    status: "ready",
    result,
    leftIndex: diffIndex(result, "left"),
    rightIndex: diffIndex(result, "right"),
  };
}

/** The path next/previous navigate to: the right document's when the entry has one. */
export function navigationPath(entry: DiffEntry): string[] {
  return entry.rightPath ?? entry.leftPath ?? [];
}

function compareSegments(a: string, b: string): number {
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b);
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function comparePaths(a: string[], b: string[]): number {
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i++) {
    const order = compareSegments(a[i] ?? "", b[i] ?? "");
    if (order !== 0) return order;
  }
  return a.length - b.length;
}

/**
 * Entries come out of `compare` in left-key order with added keys last. Navigation needs one
 * stable order: by navigation path, segment by segment, array indexes as numbers and object
 * keys by code unit, a parent before its descendants. Equal paths keep their relative order.
 * Object keys are not ordered as they appear in the document: sorting needs no parsed tree.
 */
export function orderEntries(entries: readonly DiffEntry[]): DiffEntry[] {
  return [...entries].sort((a, b) => comparePaths(navigationPath(a), navigationPath(b)));
}

const DIFF_CLASSES: Record<DiffKind, string> = {
  added: "diff-added",
  removed: "diff-removed",
  changed: "diff-changed",
};

export function diffClassName(kind: DiffKind | undefined): string | undefined {
  return kind ? DIFF_CLASSES[kind] : undefined;
}

const resultKeys = new WeakMap<DiffResult, number>();
let lastResultKey = 0;

/** The engine re-decorates only when this changes: one key per computed result, 0 for none. */
export function decorationKeyOf(state: CompareState): number {
  if (state.status !== "ready") return 0;
  let key = resultKeys.get(state.result);
  if (key === undefined) {
    key = ++lastResultKey;
    resultKeys.set(state.result, key);
  }
  return key;
}
