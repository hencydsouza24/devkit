/** File extensions whose pandoc format name is something else. */
const NAMES: Record<string, string> = { md: "markdown", typ: "typst", tex: "latex", adoc: "asciidoc" };

export function pandocArgs(sourceExt: string, targetExt: string): string[] {
  return [
    `--from=${NAMES[sourceExt] ?? sourceExt}`,
    `--to=${NAMES[targetExt] ?? targetExt}`,
    "--standalone",
    "{input}",
    "-o",
    "{output}",
  ];
}
