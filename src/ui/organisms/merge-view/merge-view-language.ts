import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

export const looksLikeJson = (text: string) => /^\s*[[{]/.test(text);

export const jsonHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--color-accent-hover)" },
    { tag: tags.string, color: "var(--color-ok)" },
    { tag: tags.number, color: "var(--color-warn)" },
    { tag: [tags.bool, tags.null], color: "var(--color-cat-convert)" },
  ]),
);
