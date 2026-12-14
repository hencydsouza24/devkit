import { parse, stringify } from "lossless-json";

export type ParseResult =
  | { ok: true; value: unknown; duplicateKeys: string[] }
  | { ok: false; message: string; line: number; column: number };

const BOM = "\uFEFF";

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
