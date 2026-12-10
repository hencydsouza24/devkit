import { parse, stringify } from "lossless-json";

export type ParseResult =
  | { ok: true; value: unknown; duplicateKeys: string[] }
  | { ok: false; message: string; line: number; column: number };

const BOM = "\uFEFF";
const MB = 1024 * 1024;

export const SIZE_LIMITS = {
  openFileBytes: 100 * MB,
  autosaveBytes: 10 * MB,
  compareBytesPerSide: 5 * MB,
  lcsCells: 4_000_000,
} as const;

function locate(text: string, message: string): { line: number; column: number } {
  const match = /position (\d+)/.exec(message);
  if (!match) return { line: 1, column: 1 };
  const position = Math.min(Number(match[1]), text.length);
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < position; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: position - lineStart + 1 };
}

export function parseJson(text: string): ParseResult {
  const source = text.startsWith(BOM) ? text.slice(1) : text;
  const duplicates = new Set<string>();
  try {
    const value = parse(source, undefined, {
      onDuplicateKey: ({ key, newValue }) => {
        duplicates.add(key);
        return newValue;
      },
    });
    return { ok: true, value, duplicateKeys: [...duplicates] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message, ...locate(source, message) };
  }
}

export function stringifyJson(value: unknown, indent: number | string): string {
  return stringify(value, undefined, indent) ?? "";
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

type SizeUse = "open" | "autosave" | "compare";

const USE_LIMITS: Record<SizeUse, { bytes: number; label: string }> = {
  open: { bytes: SIZE_LIMITS.openFileBytes, label: "open" },
  autosave: { bytes: SIZE_LIMITS.autosaveBytes, label: "library autosave" },
  compare: { bytes: SIZE_LIMITS.compareBytesPerSide, label: "compare (per side)" },
};

export function checkSize(bytes: number, use: SizeUse): { allowed: boolean; reason?: string } {
  const { bytes: limit, label } = USE_LIMITS[use];
  if (bytes <= limit) return { allowed: true };
  return { allowed: false, reason: `Over the ${limit / MB} MB limit for ${label}` };
}
