export type Precision = "word" | "char";

export interface TextDiffOptions {
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  precision: Precision;
}

export interface Chunk {
  value: string;
  type: "equal" | "insert" | "remove";
}

export interface DiffRow {
  kind: "equal" | "insert" | "remove" | "modify";
  left: { line: number; chunks: Chunk[] } | null;
  right: { line: number; chunks: Chunk[] } | null;
  hunkId: number | null;
}

export interface Hunk {
  id: number;
  leftStart: number;
  leftCount: number;
  rightStart: number;
  rightCount: number;
}

export interface TextDiffResult {
  rows: DiffRow[];
  hunks: Hunk[];
  counts: { added: number; removed: number; changed: number };
  inlineApproximate: boolean;
}

export type CollapsedRow = { kind: "collapsed"; count: number; firstRowIndex: number };
