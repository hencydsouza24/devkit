import { describe, expect, it } from "vitest";
import { pandocArgs } from "./pandoc-args";

describe("pandocArgs", () => {
  it.each([
    ["md", "docx", "--from=markdown", "--to=docx"],
    ["typ", "html", "--from=typst", "--to=html"],
    ["tex", "md", "--from=latex", "--to=markdown"],
    ["docx", "adoc", "--from=docx", "--to=asciidoc"],
  ])("%s to %s", (from, to, reader, writer) => {
    const args = pandocArgs(from, to);
    expect(args).toEqual(expect.arrayContaining([reader, writer, "--standalone", "{input}"]));
    expect(args.slice(-2)).toEqual(["-o", "{output}"]);
  });
});
