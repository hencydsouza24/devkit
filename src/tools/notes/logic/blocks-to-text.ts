interface Inline {
  type: string;
  text?: string;
  href?: string;
  styles?: Record<string, unknown>;
  content?: Inline[];
}

interface Block {
  type: string;
  props?: { level?: number; checked?: boolean; url?: string };
  content?: Inline[] | { rows: { cells: (Inline[] | { content: Inline[] })[] }[] };
  children?: Block[];
}

const MARKS = { code: "`", bold: "**", italic: "*", strike: "~~" };

function inline(parts: Inline[]): string {
  return parts
    .map((part) => {
      if (part.type === "link") return `[${inline(part.content ?? [])}](${part.href})`;
      return Object.entries(MARKS).reduce(
        (text, [style, mark]) => (part.styles?.[style] ? `${mark}${text}${mark}` : text),
        part.text ?? "",
      );
    })
    .join("");
}

function prefix({ type, props }: Block): string {
  if (type === "heading") return `${"#".repeat(props?.level ?? 1)} `;
  if (type === "bulletListItem" || type === "toggleListItem") return "- ";
  if (type === "numberedListItem") return "1. ";
  if (type === "checkListItem") return props?.checked ? "[x] " : "[ ] ";
  if (type === "quote") return "> ";
  return "";
}

function lines(blocks: Block[], indent: string): string[] {
  return blocks.flatMap((block) => {
    const { content } = block;
    const own =
      content && !Array.isArray(content)
        ? content.rows.map((row) =>
            row.cells.map((cell) => inline(Array.isArray(cell) ? cell : cell.content)).join(" | "),
          )
        : [prefix(block) + (content ? inline(content) : (block.props?.url ?? ""))];
    return [...own.map((line) => indent + line), ...lines(block.children ?? [], `${indent}  `)];
  });
}

/** A note's block JSON as markdown-like lines, so two versions can be compared line by line. */
export function blocksToText(content: string): string {
  return content ? lines(JSON.parse(content) as Block[], "").join("\n") : "";
}
