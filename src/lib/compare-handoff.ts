/** How any tool asks the Compare tool to show two texts, without depending on it. */
export const COMPARE_TOOL_ID = "compare";

export interface CompareRequest {
  leftText: string;
  rightText: string;
  leftLabel: string;
  rightLabel: string;
  view: "text" | "json";
}

let pending: CompareRequest | null = null;

export function requestCompare(request: CompareRequest): void {
  pending = request;
}

/** The waiting request, handed out once. */
export function takeCompareRequest(): CompareRequest | null {
  const request = pending;
  pending = null;
  return request;
}
