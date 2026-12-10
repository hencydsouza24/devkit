export type SaveFormat = "keep" | "formatted" | "compact";

/** How a file was written when it was loaded. `keep` writes it back the same way. */
export interface SaveStyle {
  /** Spaces per level, a tab, or null for a single minified line. */
  indent: number | "\t" | null;
  eol: "\n" | "\r\n";
  trailingNewline: boolean;
  hadBom: boolean;
}

export const DEFAULT_SAVE_STYLE: SaveStyle = {
  indent: 2,
  eol: "\n",
  trailingNewline: true,
  hadBom: false,
};

const DEFAULT_INDENT = 2;
const MAX_SPACES = 8;
// Indentation and line endings are read from the start; a megabyte tells them apart.
const SAMPLE_CHARS = 1_000_000;

export function detectIndent(text: string): number | "\t" {
  const match = /^([ \t]+)\S/m.exec(text.slice(0, SAMPLE_CHARS));
  if (!match) return DEFAULT_INDENT;
  const lead = match[1];
  if (lead.startsWith("\t")) return "\t";
  return lead.length <= MAX_SPACES ? lead.length : DEFAULT_INDENT;
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

/** `text` is as decoded from disk (without its BOM); `hadBom` says whether it had one. */
export function detectSaveStyle(text: string, hadBom = false): SaveStyle {
  const body = text.replace(/\r?\n$/, "");
  const sample = text.slice(0, SAMPLE_CHARS);
  const crlf = countMatches(sample, /\r\n/g);
  const lf = countMatches(sample, /\n/g) - crlf;
  return {
    indent: /[\r\n]/.test(body) ? detectIndent(sample) : null,
    eol: crlf > lf ? "\r\n" : "\n",
    trailingNewline: text.endsWith("\n"),
    hadBom,
  };
}

export interface SaveLayout {
  indent: number | "\t" | null;
  eol: "\n" | "\r\n";
  trailingNewline: boolean;
}

/** What each format writes. Every format keeps the file's trailing newline and BOM. */
export function resolveSaveLayout(format: SaveFormat, style: SaveStyle): SaveLayout {
  switch (format) {
    case "keep":
      return { indent: style.indent, eol: style.eol, trailingNewline: style.trailingNewline };
    case "formatted":
      return { indent: 2, eol: "\n", trailingNewline: style.trailingNewline };
    case "compact":
      return { indent: null, eol: style.eol, trailingNewline: style.trailingNewline };
  }
}

function describeIndent(indent: SaveLayout["indent"]): string {
  if (indent === null) return "minified";
  if (indent === "\t") return "tab indent";
  return `${indent}-space indent`;
}

export function describeSave(format: SaveFormat, style: SaveStyle): string {
  const layout = resolveSaveLayout(format, style);
  const parts = [
    describeIndent(layout.indent),
    layout.eol === "\n" ? "LF" : "CRLF",
    layout.trailingNewline ? "trailing newline" : "no trailing newline",
  ];
  if (style.hadBom) parts.push("BOM");
  return `Save will write: ${parts.join(", ")}`;
}

const BOM_BYTES = [0xef, 0xbb, 0xbf];

export function encodeForWrite(text: string, bom: boolean): Uint8Array {
  const body = new TextEncoder().encode(text);
  if (!bom) return body;
  const bytes = new Uint8Array(BOM_BYTES.length + body.length);
  bytes.set(BOM_BYTES);
  bytes.set(body, BOM_BYTES.length);
  return bytes;
}
