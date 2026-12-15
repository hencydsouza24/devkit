---
name: devkit
description: A dark design-tool canvas for developer tools, with one colour per kind of tool.
colors:
  paper: "#1b1c20"
  panel: "#24262b"
  rule: "#3a3e47"
  dot: "#3a3d45"
  ink: "#eceef2"
  ink-muted: "#a3a9b4"
  rail: "#141518"
  rail-hover: "#262930"
  rail-text: "#d7d9de"
  rail-muted: "#9aa0ab"
  accent: "#4c8dff"
  accent-fg: "#06101f"
  accent-hover: "#74a7ff"
  cat-format: "#4c8dff"
  cat-encode: "#f2b91c"
  cat-hash: "#3fbf74"
  cat-text: "#9d76f0"
  cat-network: "#2fb4cf"
  cat-convert: "#e062a0"
  ok: "#5fd08a"
  ok-fill: "#3fbf74"
  warn: "#f2b91c"
  warn-fill: "#f2b91c"
  error: "#ff7b72"
typography:
  title:
    fontFamily: "Zen Kaku Gothic New, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
  headline:
    fontFamily: "Zen Kaku Gothic New, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 500
  body:
    fontFamily: "Zen Kaku Gothic New, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  label:
    fontFamily: "Zen Kaku Gothic New, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.05em"
  code:
    fontFamily: "JetBrains Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "13px"
    fontWeight: 400
rounded:
  control: "8px"
  panel: "10px"
spacing:
  grid: "16px"
  sm: "8px"
  md: "16px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-fg}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 16px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 12px"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
---

# Design System: devkit

## Overview

**Creative North Star: "The Canvas"** (replaces "The Study Notebook", 2026-12-11)

devkit is a workbench for developers and designers, so it opens like a design tool: graphite chrome, a dot-grid artboard under the work, and one electric blue for selection and action. Content is the brightest thing on screen. Colour is otherwise used to tell the kinds of tool apart, one fixed hue per category.

**Key Characteristics:**
- Dark graphite surfaces separated by tone and 1px rules.
- One electric blue: selected tool, primary action, focus.
- State is carried by shape as well as colour (solid, dashed, double).
- Everything offline, local, and keyboard reachable.

## Colors

Graphite neutrals, one electric blue, and a fixed wheel of category hues. `src/styles/tokens.css` is the source of truth.

### Primary
- **Selection Blue** (#4c8dff, hover #74a7ff): the selected tool, the primary action, focus rings, and the Format category. Text on it is #06101f.

### Secondary
- **Category Wheel**: Format = blue (#4c8dff), Encode = mustard (#f2b91c), Hash = green (#3fbf74), Text = violet (#9d76f0), Network = teal (#2fb4cf), Convert = magenta (#e062a0). Each is used for a tool's tab, band, and nothing else.

### Neutral
- **Rail** (#141518): the tool list. **Canvas** (#1b1c20): the app ground.
- **Artboard** (#24262b): panes and inputs, over the dot grid.
- **Rule** (#3a3e47): borders and dividers. **Dot** (#3a3d45): the dot grid.
- **Ink** (#eceef2): text. **Muted Ink** (#a3a9b4): secondary text.

### State
- **Valid** text #5fd08a, mark #3fbf74. **Working** #f2b91c. **Error** #ff7b72.

### Named Rules
**The One Hue Per Tool Rule.** A tool owns exactly one category hue. It is used for the tab and band, never for body text or status.
**The Shape Before Hue Rule.** Every state has a shape difference (solid, dashed, double) so colour is never the only signal.

## Typography

**UI Font:** Zen Kaku Gothic New (with system-ui fallback), self-hosted via Fontsource.
**Code Font:** JetBrains Mono (with ui-monospace fallback), used only for code, data, and measurement.

**Character:** a friendly, slightly rounded Japanese gothic for labels, paired with a plain workhorse mono for content.

### Hierarchy
- **Title** (700, 22px): the open tool's name.
- **Headline** (500, 18px): section headings in documentation and settings.
- **Body** (400, 14px): all interface text.
- **Label** (700, 12px, +0.05em): pane headers and rail group labels.
- **Code** (400, 13px / 20px): editors, output, and the status strip.

### Named Rules
**The Mono Means Data Rule.** Monospace marks code, values, and measurements. It is never used as decoration for "technical" labels.

## Layout

A fixed 248px rail, a 56px top bar, a work area, and a 32px status strip. The work area is two side-by-side panes (input, output) with 20px gutters. Spacing follows a 16px base grid, matching the dot grid, with 8px as the half step. Panes scroll internally; the shell never scrolls.

## Elevation & Depth

Flat. Depth comes from tonal layering: canvas ground, artboard panes, and ruled borders. There are no shadows at rest. Focus is a 2px blue outline with a 2px offset.

## Shapes

Controls are 8px radius, panes are 10px, tags 4px, status marks are circles. Borders are 1px ruled lines. The error state uses a 2px dashed border; "working" uses a dashed ring; error marks use a double ring.

## Components

### Buttons
- **Shape:** 8px radius, 36px tall, 16px side padding, 14px medium text.
- **Primary:** blue fill, near-black text; hover shifts to #74a7ff.
- **Secondary:** artboard fill, ruled border, ink text. **Ghost:** transparent, tinted on hover.
- **Disabled:** 50% opacity, no pointer events.

### Inputs / Fields
- **Style:** 36px, artboard fill, 1px ruled border, 8px radius.
- **Hover:** border moves to Dot.
- **Error:** 2px dashed vermilion border with `aria-invalid`.

### Switch
- 36 x 20px track; off is canvas with a ruled border and an ink thumb, on is blue with a near-black thumb.

### Panel
- Dot-grid body over artboard, 10px radius, ruled border, and a header with a 12px bold label and mono metadata.

### Status Badge
- A 10px mark plus a mono label. Valid is a solid dot, working a dashed ring, error a double ring.

## Do's and Don'ts

### Do:
- **Do** keep the dot grid at 16px and Dot (#3a3d45); it is felt, not seen.
- **Do** reserve blue for selection, the single primary action, and focus.
- **Do** pair every state colour with a shape and a text label.
- **Do** keep the app usable by keyboard alone, with a visible focus ring.
- **Do** keep motion to arrivals and feedback: 100–180ms, opacity and transform, exponential ease-out. A theme change crossfades the window. Reduced motion turns it all off.
- **Do** let the desktop window act like a Mac app: overlay title bar (the traffic lights sit over the sidebar, which is translucent), UI text not selectable, no rubber-banding, system menus only. All of it hangs off the `native:` variant, so Storybook and the browser stay opaque.

### Don't:
- **Don't** use glow, gradients, or glass; the canvas is flat. Dark is the default; Settings offers light, system and four accents. Every colour in `tokens.css` is a `light-dark()` pair, and the values listed here are the dark ones.
- **Don't** use category hues as text colour or for status.
- **Don't** add shadows at rest or nested cards.
- **Don't** set mono type for labels that are not data.