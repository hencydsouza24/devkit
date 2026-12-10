import { parseJson, stringifyJson } from "@/tools/json-editor/logic/content";
import { repairJson } from "@/tools/json-editor/logic/repair";
import type { DocumentsStore } from "@/tools/json-editor/store/documents-store";

export type SaveFormat = "keep" | "formatted" | "compact";

export type TextActionResult = { ok: true; text: string } | { ok: false; message: string };

const FORMAT_INDENT = 2;
const NOT_OPEN = "Document is not open";

function transform(
  text: string,
  verb: "format" | "compact",
  write: (value: unknown) => string,
): TextActionResult {
  if (text.trim() === "") return { ok: false, message: `Nothing to ${verb}` };
  const parsed = parseJson(text);
  if (!parsed.ok) {
    return {
      ok: false,
      message: `Cannot ${verb}: invalid JSON at line ${parsed.line}, column ${parsed.column}`,
    };
  }
  return { ok: true, text: write(parsed.value) };
}

export function formatText(text: string): TextActionResult {
  return transform(text, "format", (value) => stringifyJson(value, FORMAT_INDENT));
}

export function compactText(text: string): TextActionResult {
  return transform(text, "compact", (value) => stringifyJson(value, 0));
}

/**
 * The exact text to write to disk. A document that does not parse is written
 * unchanged whatever the format, so saving never loses or invents content.
 */
export function serializeForSave(
  text: string,
  format: SaveFormat,
  detectedIndent: number | "\t",
): string {
  const parsed = parseJson(text);
  if (!parsed.ok) return text;
  switch (format) {
    case "keep":
      return stringifyJson(parsed.value, detectedIndent);
    case "formatted":
      return stringifyJson(parsed.value, FORMAT_INDENT);
    case "compact":
      return stringifyJson(parsed.value, 0);
  }
}

export interface RepairProposal {
  original: string;
  repaired: string;
}

export type RepairOutcome =
  | { kind: "unchanged" }
  | ({ kind: "proposal" } & RepairProposal)
  | { kind: "failed"; message: string };

export function repairText(text: string): RepairOutcome {
  const result = repairJson(text);
  if (!result.ok) return { kind: "failed", message: result.message };
  if (!result.changed) return { kind: "unchanged" };
  return { kind: "proposal", original: text, repaired: result.text };
}

/** The text the document should hold once the user has decided. */
export function resolveRepair(proposal: RepairProposal, decision: "accept" | "revert"): string {
  return decision === "accept" ? proposal.repaired : proposal.original;
}

export interface TextActions {
  formatPanel(documentId: string): Promise<TextActionResult>;
  compactPanel(documentId: string): Promise<TextActionResult>;
  /** Proposes only: the text changes when `applyRepair` is called with "accept". */
  repairPanel(documentId: string): RepairOutcome;
  applyRepair(
    documentId: string,
    proposal: RepairProposal,
    decision: "accept" | "revert",
  ): Promise<void>;
}

export function createTextActions(store: DocumentsStore): TextActions {
  const read = (id: string) => store.getState().documents[id];

  async function apply(
    id: string,
    run: (text: string) => TextActionResult,
  ): Promise<TextActionResult> {
    const current = read(id);
    if (!current) return { ok: false, message: NOT_OPEN };
    const result = run(current.text);
    if (result.ok) await store.getState().setText(id, result.text);
    return result;
  }

  return {
    formatPanel: (id) => apply(id, formatText),
    compactPanel: (id) => apply(id, compactText),
    repairPanel(id) {
      const current = read(id);
      return current ? repairText(current.text) : { kind: "failed", message: NOT_OPEN };
    },
    async applyRepair(id, proposal, decision) {
      if (decision === "accept") await store.getState().setText(id, resolveRepair(proposal, "accept"));
    },
  };
}
