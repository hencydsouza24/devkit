import { isLosslessNumber } from "lossless-json";

export type DiffKind = "added" | "removed" | "changed";

export interface DiffEntry {
  kind: DiffKind;
  leftPath: string[] | null;
  rightPath: string[] | null;
}

export interface DiffResult {
  entries: DiffEntry[];
  counts: { added: number; removed: number; changed: number };
  approximate: boolean;
}

export interface CompareOptions {
  maxLcsCells?: number;
  maxDepth?: number;
}

const DEFAULT_MAX_LCS_CELLS = 4_000_000;
const DEFAULT_MAX_DEPTH = 200;
const KEY_DEPTH_LIMIT = 256;
const NO_ID = -1;

type ValueKind = "object" | "array" | "number" | "string" | "boolean" | "null" | "other";

function kindOf(value: unknown): ValueKind {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (isLosslessNumber(value)) return "number";
  switch (typeof value) {
    case "object":
      return "object";
    case "number":
    case "bigint":
      return "number";
    case "string":
      return "string";
    case "boolean":
      return "boolean";
    default:
      return "other";
  }
}

function isContainer(kind: ValueKind): boolean {
  return kind === "object" || kind === "array";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function scalarSignature(value: unknown, kind: ValueKind): string {
  switch (kind) {
    case "null":
      return "z";
    case "boolean":
      return value === true ? "t" : "f";
    case "string":
      return `s${String(value)}`;
    case "number":
      return `n${isLosslessNumber(value) ? value.value.trim() : String(value)}`;
    default:
      return `x${String(value)}`;
  }
}

/** Iterative deep equality: safe on arbitrarily deep input. */
function deepEqual(left: unknown, right: unknown): boolean {
  const stack: [unknown, unknown][] = [[left, right]];
  while (stack.length > 0) {
    const pair = stack.pop();
    if (!pair) break;
    const [a, b] = pair;
    const kind = kindOf(a);
    if (kind !== kindOf(b)) return false;
    if (kind === "array") {
      const la = a as unknown[];
      const lb = b as unknown[];
      if (la.length !== lb.length) return false;
      for (let i = 0; i < la.length; i++) stack.push([la[i], lb[i]]);
    } else if (kind === "object") {
      const ra = asRecord(a);
      const rb = asRecord(b);
      const keys = Object.keys(ra);
      if (keys.length !== Object.keys(rb).length) return false;
      for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(rb, key)) return false;
        stack.push([ra[key], rb[key]]);
      }
    } else if (kind === "other") {
      if (!Object.is(a, b)) return false;
    } else if (scalarSignature(a, kind) !== scalarSignature(b, kind)) {
      return false;
    }
  }
  return true;
}

/**
 * Hash-consing: structurally equal values share one small integer id, so deep
 * equality of two nodes becomes an integer comparison. Values nested deeper
 * than KEY_DEPTH_LIMIT get NO_ID and fall back to the iterative deepEqual.
 */
function createInterner() {
  const table = new Map<string, number>();
  const memo = new WeakMap<object, number>();

  function intern(signature: string): number {
    const known = table.get(signature);
    if (known !== undefined) return known;
    const id = table.size;
    table.set(signature, id);
    return id;
  }

  function idOf(value: unknown, budget: number): number {
    const kind = kindOf(value);
    if (!isContainer(kind)) return intern(scalarSignature(value, kind));
    const cached = memo.get(value as object);
    if (cached !== undefined) return cached;
    if (budget <= 0) return NO_ID;
    let signature: string;
    if (kind === "array") {
      const ids: number[] = [];
      for (const item of value as unknown[]) {
        const id = idOf(item, budget - 1);
        if (id === NO_ID) return NO_ID;
        ids.push(id);
      }
      signature = `a${ids.join(",")}`;
    } else {
      const record = asRecord(value);
      const flat: (string | number)[] = [];
      for (const key of Object.keys(record).sort()) {
        const id = idOf(record[key], budget - 1);
        if (id === NO_ID) return NO_ID;
        flat.push(key, id);
      }
      signature = `o${JSON.stringify(flat)}`;
    }
    const id = intern(signature);
    memo.set(value as object, id);
    return id;
  }

  return { idOf: (value: unknown) => idOf(value, KEY_DEPTH_LIMIT) };
}

export function compare(left: unknown, right: unknown, options: CompareOptions = {}): DiffResult {
  const maxLcsCells = options.maxLcsCells ?? DEFAULT_MAX_LCS_CELLS;
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const entries: DiffEntry[] = [];
  const counts = { added: 0, removed: 0, changed: 0 };
  let approximate = false;
  const interner = createInterner();
  const leftPath: string[] = [];
  const rightPath: string[] = [];

  function emit(kind: DiffKind): void {
    counts[kind]++;
    entries.push({
      kind,
      leftPath: kind === "added" ? null : leftPath.slice(),
      rightPath: kind === "removed" ? null : rightPath.slice(),
    });
  }

  function same(a: unknown, ida: number, b: unknown, idb: number): boolean {
    if (ida !== NO_ID && idb !== NO_ID) return ida === idb;
    if (ida !== idb && (ida !== NO_ID || idb !== NO_ID)) return false;
    return deepEqual(a, b);
  }

  function visit(l: unknown, r: unknown, depth: number): void {
    const kind = kindOf(l);
    if (kind !== kindOf(r)) {
      emit("changed");
      return;
    }
    if (!isContainer(kind)) {
      if (kind === "other" ? !Object.is(l, r) : scalarSignature(l, kind) !== scalarSignature(r, kind)) {
        emit("changed");
      }
      return;
    }
    const idl = interner.idOf(l);
    const idr = interner.idOf(r);
    if (idl !== NO_ID && idl === idr) return;
    if (depth >= maxDepth) {
      if (!same(l, idl, r, idr)) emit("changed");
      return;
    }
    if (kind === "array") visitArrays(l as unknown[], r as unknown[], depth);
    else visitObjects(asRecord(l), asRecord(r), depth);
  }

  function visitChild(l: unknown, lKey: string, r: unknown, rKey: string, depth: number): void {
    leftPath.push(lKey);
    rightPath.push(rKey);
    visit(l, r, depth + 1);
    leftPath.pop();
    rightPath.pop();
  }

  function emitSingle(kind: "added" | "removed", key: string): void {
    const path = kind === "added" ? rightPath : leftPath;
    path.push(key);
    emit(kind);
    path.pop();
  }

  function visitObjects(l: Record<string, unknown>, r: Record<string, unknown>, depth: number): void {
    const has = (o: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(o, key);
    for (const key of Object.keys(l)) {
      if (has(r, key)) visitChild(l[key], key, r[key], key, depth);
      else emitSingle("removed", key);
    }
    for (const key of Object.keys(r)) {
      if (!has(l, key)) emitSingle("added", key);
    }
  }

  function pairGap(l: unknown[], li: number, lEnd: number, r: unknown[], ri: number, rEnd: number, depth: number): void {
    let i = li;
    let j = ri;
    for (; i < lEnd && j < rEnd; i++, j++) visitChild(l[i], String(i), r[j], String(j), depth);
    for (; i < lEnd; i++) emitSingle("removed", String(i));
    for (; j < rEnd; j++) emitSingle("added", String(j));
  }

  function visitArrays(l: unknown[], r: unknown[], depth: number): void {
    const lIds = l.map((item) => interner.idOf(item));
    const rIds = r.map((item) => interner.idOf(item));
    const eq = (i: number, j: number) => same(l[i], lIds[i] ?? NO_ID, r[j], rIds[j] ?? NO_ID);

    let start = 0;
    while (start < l.length && start < r.length && eq(start, start)) start++;
    let lEnd = l.length;
    let rEnd = r.length;
    while (lEnd > start && rEnd > start && eq(lEnd - 1, rEnd - 1)) {
      lEnd--;
      rEnd--;
    }

    const n = lEnd - start;
    const m = rEnd - start;
    if (n === 0 || m === 0 || (n + 1) * (m + 1) > maxLcsCells) {
      if (n > 0 && m > 0) approximate = true;
      pairGap(l, start, lEnd, r, start, rEnd, depth);
      return;
    }

    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * width + j] = eq(start + i, start + j)
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
      }
    }

    let i = 0;
    let j = 0;
    let gapL = start;
    let gapR = start;
    while (i < n && j < m) {
      if (eq(start + i, start + j)) {
        pairGap(l, gapL, start + i, r, gapR, start + j, depth);
        i++;
        j++;
        gapL = start + i;
        gapR = start + j;
      } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) {
        i++;
      } else {
        j++;
      }
    }
    pairGap(l, gapL, lEnd, r, gapR, rEnd, depth);
  }

  visit(left, right, 0);
  return { entries, counts, approximate };
}

export function diffIndex(result: DiffResult, side: "left" | "right"): (path: string[]) => DiffKind | undefined {
  const index = new Map<string, DiffKind>();
  for (const entry of result.entries) {
    const path = side === "left" ? entry.leftPath : entry.rightPath;
    if (path) index.set(JSON.stringify(path), entry.kind);
  }
  return (path) => index.get(JSON.stringify(path));
}
