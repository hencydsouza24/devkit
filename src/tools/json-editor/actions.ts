import {
  DEFAULT_SAVE_STYLE,
  detectSaveStyle,
  resolveSaveLayout,
  type SaveFormat,
  type SaveStyle,
} from "@/lib/files/format-policy";
import { parseJson, stringifyJson } from "@/tools/json-editor/logic/content";
import { repairJson } from "@/tools/json-editor/logic/repair";
import type { DocumentsStore } from "@/tools/json-editor/store/documents-store";

export type { SaveFormat };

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
 * The exact text to write to disk (a BOM, if the file had one, is added when writing).
 * A document that does not parse is written unchanged whatever the format, so
 * saving never loses or invents content.
 */
export function serializeForSave(
  text: string,
  format: SaveFormat,
  style: SaveStyle = DEFAULT_SAVE_STYLE,
): string {
  const parsed = parseJson(text);
  if (!parsed.ok) return text;
  const layout = resolveSaveLayout(format, style);
  const json = stringifyJson(parsed.value, layout.indent ?? 0);
  // Line breaks in the output are structural: inside strings they are escaped.
  const written = layout.eol === "\r\n" ? json.replace(/\n/g, "\r\n") : json;
  return layout.trailingNewline ? written + layout.eol : written;
}

/**
 * The style `keep` reproduces: what was recorded when the file was loaded or last
 * saved; else, for a file document restored after a restart, what its text looks like
 * now; else (scratch and library documents) two-space LF.
 */
export function effectiveSaveStyle(
  known: SaveStyle | undefined,
  doc: { kind: string; text: string },
): SaveStyle {
  if (known) return known;
  return doc.kind === "file" ? detectSaveStyle(doc.text) : DEFAULT_SAVE_STYLE;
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
