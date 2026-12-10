const LINE_BREAK = /\r\n|\n/;

export type Eol = "\n" | "\r\n";

export interface Doc {
  lines: string[];
  finalEol: boolean;
}

/** A document is its lines (no terminators) plus whether the last line ends with a newline. */
export function parseDoc(text: string): Doc {
  if (text === "") return { lines: [], finalEol: false };
  const lines = text.split(LINE_BREAK);
  const finalEol = lines[lines.length - 1] === "";
  if (finalEol) lines.pop();
  return { lines, finalEol };
}

/** Majority rule: more CRLF than bare LF gives CRLF, ties and single-line text give LF. */
export function detectEol(text: string): Eol {
  let crlf = 0;
  let lf = 0;
  let at = text.indexOf("\n");
  while (at !== -1) {
    if (at > 0 && text.charCodeAt(at - 1) === 13) crlf++;
    else lf++;
    at = text.indexOf("\n", at + 1);
  }
  return crlf > lf ? "\r\n" : "\n";
}

export function joinDoc(doc: Doc, eol: Eol): string {
  if (doc.lines.length === 0) return "";
  return doc.lines.join(eol) + (doc.finalEol ? eol : "");
}
