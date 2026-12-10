const DEFAULT_INDENT = 2;

export function detectIndent(text: string): number | "\t" {
  const match = /^([ \t]+)\S/m.exec(text);
  if (!match) return DEFAULT_INDENT;
  const lead = match[1];
  if (lead.startsWith("\t")) return "\t";
  return lead.length === 2 || lead.length === 4 ? lead.length : DEFAULT_INDENT;
}
