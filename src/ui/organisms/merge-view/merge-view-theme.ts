import { EditorView } from "@codemirror/view";

const mix = (token: string, percent: number) =>
  `color-mix(in srgb, var(${token}) ${percent}%, transparent)`;
// Kept faint so syntax colours stay readable; the underline is what marks the exact characters.
const REMOVED_LINE = mix("--color-error", 10);
const REMOVED_TEXT = mix("--color-error", 14);
const ADDED_LINE = mix("--color-ok-fill", 10);
const ADDED_TEXT = mix("--color-ok-fill", 14);
const underline = (token: string) => `inset 0 -2px var(${token})`;

export const mergeViewTheme = EditorView.theme(
  {
    "&": { backgroundColor: "var(--color-paper)", color: "var(--color-ink)", fontSize: "var(--text-sm)" },
    "&.cm-focused": { outline: "2px solid var(--color-accent)", outlineOffset: "-2px" },
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.7" },
    ".cm-placeholder": { color: "var(--color-ink-muted)" },
    ".cm-content": { caretColor: "var(--color-ink)", padding: "8px 0" },
    ".cm-cursor": { borderLeftColor: "var(--color-ink)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { background: mix("--color-accent", 22) },
    ".cm-gutters": {
      backgroundColor: "var(--color-panel)",
      color: "var(--color-ink-muted)",
      borderRight: "1px solid var(--color-rule)",
    },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: mix("--color-ink", 6) },
    "&.cm-merge-a .cm-changedLine, .cm-deletedChunk": { backgroundColor: REMOVED_LINE },
    "&.cm-merge-b .cm-changedLine, .cm-inlineChangedLine": { backgroundColor: ADDED_LINE },
    "&.cm-merge-a .cm-changedText, .cm-deletedChunk .cm-deletedText": { background: REMOVED_TEXT, boxShadow: underline("--color-error") },
    "&.cm-merge-b .cm-changedText": { background: ADDED_TEXT, boxShadow: underline("--color-ok-fill") },
    "&.cm-merge-a .cm-changedLineGutter, .cm-deletedLineGutter": { background: "var(--color-error)" },
    "&.cm-merge-b .cm-changedLineGutter": { background: "var(--color-ok-fill)" },
    ".cm-collapsedLines": {
      background: "var(--color-panel)",
      color: "var(--color-ink-muted)",
      padding: "4px 12px",
      cursor: "pointer",
    },
  },
);
