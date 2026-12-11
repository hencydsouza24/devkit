export type Eol = "\n" | "\r\n";

/**
 * A document is its lines (no terminators) plus each line's own terminator. Only the last
 * line can be unterminated (""). Keeping terminators per line lets a merge leave every
 * line it does not touch byte-identical.
 */
export interface Doc {
  lines: string[];
  eols: string[];
}

export function parseDoc(text: string): Doc {
  const lines: string[] = [];
  const eols: string[] = [];
  let start = 0;
  let at = text.indexOf("\n");
  while (at !== -1) {
    const crlf = at > start && text.charCodeAt(at - 1) === 13;
    lines.push(text.slice(start, crlf ? at - 1 : at));
    eols.push(crlf ? "\r\n" : "\n");
    start = at + 1;
    at = text.indexOf("\n", start);
  }
  if (start < text.length) {
    lines.push(text.slice(start));
    eols.push("");
  }
  return { lines, eols };
}

/** Majority rule: more CRLF than bare LF gives CRLF; ties and unterminated text give LF. */
export function majorityEol(doc: Doc): Eol {
  let crlf = 0;
  let lf = 0;
  for (const eol of doc.eols) {
    if (eol === "\r\n") crlf++;
    else if (eol === "\n") lf++;
  }
  return crlf > lf ? "\r\n" : "\n";
}

export function hasFinalEol(doc: Doc): boolean {
  return doc.eols.length > 0 && doc.eols[doc.eols.length - 1] !== "";
}

export function joinDoc(doc: Doc): string {
  const parts: string[] = new Array<string>(doc.lines.length);
  for (let i = 0; i < doc.lines.length; i++) parts[i] = doc.lines[i] + doc.eols[i];
  return parts.join("");
}
