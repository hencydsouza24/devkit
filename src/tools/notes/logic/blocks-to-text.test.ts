import { describe, expect, it } from "vitest";
import { blocksToText } from "./blocks-to-text";

const text = (value: string, styles = {}) => ({ type: "text", text: value, styles });

describe("blocksToText", () => {
  it("writes headings, lists, styles, links, tables and nesting as lines", () => {
    const blocks = [
      { type: "heading", props: { level: 2 }, content: [text("Plan")] },
      {
        type: "checkListItem",
        props: { checked: true },
        content: [text("ship ", { bold: true })],
        children: [{ type: "bulletListItem", content: [{ type: "link", href: "u", content: [text("docs")] }] }],
      },
      { type: "table", content: { rows: [{ cells: [[text("a")], { content: [text("b")] }] }] } },
    ];
    expect(blocksToText(JSON.stringify(blocks))).toBe("## Plan\n[x] **ship **\n  - [docs](u)\na | b");
    expect(blocksToText("")).toBe("");
  });
});
