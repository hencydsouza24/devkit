import { byteLength, checkSize } from "@/lib/files/size";
import {
  diffText,
  type TextDiffOptions,
  type TextDiffResult,
} from "@/lib/text-diff/text-diff";

export const MAX_COMBINED_LINES = 200_000;

export type TextDiffState =
  | { status: "unavailable"; reason: string }
  | {
      status: "ready";
      result: TextDiffResult;
      /** The texts the result was computed from: a merge is only valid against these. */
      source: { leftText: string; rightText: string };
    };

export interface TextDiffInput {
  leftText: string;
  rightText: string;
  options: TextDiffOptions;
}

function countLines(text: string): number {
  if (text === "") return 0;
  let count = 1;
  let at = text.indexOf("\n");
  while (at !== -1 && at < text.length - 1) {
    count++;
    at = text.indexOf("\n", at + 1);
  }
  return count;
}

function sideTooBig(side: "Left" | "Right", text: string): string | null {
  const size = checkSize(byteLength(text), "compare");
  return size.allowed ? null : `${side} side: ${size.reason}`;
}

export function deriveTextDiffState({ leftText, rightText, options }: TextDiffInput): TextDiffState {
  const tooBig = sideTooBig("Left", leftText) ?? sideTooBig("Right", rightText);
  if (tooBig) return { status: "unavailable", reason: `${tooBig}: too large to diff as text` };
  if (countLines(leftText) + countLines(rightText) > MAX_COMBINED_LINES) {
    return {
      status: "unavailable",
      reason: `Over ${MAX_COMBINED_LINES.toLocaleString("en-US")} lines in total: too large to diff as text`,
    };
  }
  return {
    status: "ready",
    result: diffText(leftText, rightText, options),
    source: { leftText, rightText },
  };
}
