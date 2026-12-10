import { jsonrepair } from "jsonrepair";
import { parseJson } from "@/tools/json-editor/logic/content";

export type RepairResult =
  | { ok: true; text: string; changed: boolean }
  | { ok: false; message: string };

const QUOTES = new Set(["'", '"', "‘", "“", "`"]);

// jsonrepair turns any bare text into a JSON string; only accept that when the input was quoted.
function isUnquotedText(original: string, repaired: string): boolean {
  return repaired.startsWith('"') && !QUOTES.has(original.trimStart().charAt(0));
}

export function repairJson(text: string): RepairResult {
  if (parseJson(text).ok) return { ok: true, text, changed: false };
  try {
    const repaired = jsonrepair(text);
    if (isUnquotedText(text, repaired)) {
      return { ok: false, message: "Text is not recognisable as JSON" };
    }
    return { ok: true, text: repaired, changed: repaired !== text };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
