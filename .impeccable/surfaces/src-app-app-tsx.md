---
version: 1
slug: "src-app-app-tsx"
primary_target: "src/app/app.tsx"
related_targets: []
---

# Surface brief: devkit app shell and design system

Mode: Operate. Visitor: the author, mid-task as a developer. Job: paste, transform, inspect, copy out. Frequent, keyboard-first, offline, local only.

## Direction contract

THESIS: devkit opens like a study notebook: calm paper, a whisper of dot grid under the work, one colour per family of tool. It refuses the dark-neon dev-tool default.

OWN-WORLD: Japanese study stationery. Ultramarine (#2B3FD6) rail with tool tabs, pale green-white paper (#F5F7F2), ink #14182B. Category hues from one fixed wheel: format blue, encode mustard, hash green, text violet, network teal, convert magenta. Vermilion is reserved for errors. Zen Kaku Gothic New for UI, JetBrains Mono for code. Dot-ruled panes at a 16px grid.

STORY: the user sees one coherent notebook of tools, knows the category of any tool by its colour tab before reading its name, and finishes the job without the interface asking for attention.

FIRST VIEWPORT: 248px ultramarine rail of grouped tools with a category tab each; a 56px top bar (tool title, secondary actions, one primary action); two dot-grid panes side by side (input, output); a 32px mono status strip showing validity, timing and "Local only, works offline".

FORM: Campus Dot-Grid, assigned by the roll (candidate 5 of 5 grounded). seed: 2b8c70ccacd3da0a. Raises: state carried by shape (solid, dashed, doubled) as well as hue; each tool category owns one fixed hue.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
