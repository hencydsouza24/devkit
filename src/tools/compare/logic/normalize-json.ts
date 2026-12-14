import { isLosslessNumber } from "lossless-json";
import { parseJson, stringifyJson } from "@/lib/json/parse";

export type NormalizedJson =
  | { ok: true; text: string; duplicateKeys: string[] }
  | { ok: false; message: string; line: number; column: number };

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  // LosslessNumber is an object too, and must reach stringify untouched.
  if (value === null || typeof value !== "object" || isLosslessNumber(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, child]) => [key, sortKeys(child)]),
  );
}

/** JSON with sorted keys and one indentation, so only differences in data remain. */
export function normalizeJson(text: string): NormalizedJson {
  if (text.trim() === "") return { ok: true, text: "", duplicateKeys: [] };
  const parsed = parseJson(text);
  if (!parsed.ok) return parsed;
  try {
    return { ok: true, text: stringifyJson(sortKeys(parsed.value), 2), duplicateKeys: parsed.duplicateKeys };
  } catch {
    return { ok: false, message: "The document is nested too deeply to format", line: 1, column: 1 };
  }
}
