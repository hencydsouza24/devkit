---
name: devkit
description: A calm study-notebook workspace for developer tools, with one colour per kind of tool.
colors:
  paper: "#f5f7f2"
  panel: "#fbfcf9"
  rule: "#cbd4ce"
  dot: "#b9c7c2"
  ink: "#14182b"
  ink-muted: "#565f6c"
  rail: "#2b3fd6"
  rail-hover: "#3548e0"
  rail-text: "#e4e8ff"
  rail-muted: "#c8d0ff"
  accent: "#2b3fd6"
  accent-fg: "#ffffff"
  cat-format: "#2b3fd6"
  cat-encode: "#f2b91c"
  cat-hash: "#2e9e5b"
  cat-text: "#7a4bd6"
  cat-network: "#0e8fa6"
  cat-convert: "#c2377f"
  ok: "#1f7a45"
  ok-fill: "#2e9e5b"
  warn: "#8a5a00"
  warn-fill: "#f2b91c"
  error: "#c62d22"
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
  control: "6px"
  panel: "8px"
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
    backgroundColor: "{colors.rail-hover}"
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

**Creative North Star: "The Study Notebook"**

devkit opens like a notebook on a desk: calm pale paper, a faint dot grid under the work, and an ultramarine cover rail that holds the tools. It is a place to get a small job done and leave, so the interface never asks for attention. Colour is used for one job above all: telling the kinds of tool apart at a glance, one fixed hue per category.

The system is light, quiet, and dense without feeling cramped. It uses real panes on a dot grid, standard controls, and a strict 16px rhythm. It rejects the dark-neon developer-tool default, decorative gradients, and any costume of a terminal.

**Key Characteristics:**
- Pale green-white paper with a dot grid that stays a whisper.
- One ultramarine rail and accent; category hues on tabs and bands only.
- State is carried by shape as well as colour (solid, dashed, double).
- Everything offline, local, and keyboard reachable.

## Colors

A restrained paper-and-ink palette with one committed ultramarine and a fixed wheel of category hues.

### Primary
- **Cover Ultramarine** (#2b3fd6): the rail, the primary action, focus rings, and the Format category. Its rarity on the paper gives it weight.

### Secondary
- **Category Wheel**: Format = ultramarine (#2b3fd6), Encode = mustard (#f2b91c), Hash = grass (#2e9e5b), Text = violet (#7a4bd6), Network = teal (#0e8fa6), Convert = magenta (#c2377f). Each is used for a tool's tab, band, and nothing else.

### Neutral
- **Notebook Paper** (#f5f7f2): the app ground.
- **Page White** (#fbfcf9): panes and inputs, always over the dot grid.
- **Ruled Line** (#cbd4ce): borders and dividers.
- **Dot Grey** (#b9c7c2): the dot grid and hover borders.
- **Ink** (#14182b): text. **Margin Ink** (#565f6c): secondary text (AA on paper and panel).

### State
- **Valid** text #1f7a45, mark #2e9e5b. **Working** text #8a5a00, mark mustard. **Error** #c62d22. Mustard and magenta never carry text on paper.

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

Flat. Depth comes from tonal layering: paper ground, page-white panes, and ruled borders. There are no shadows at rest. Focus is a 2px ultramarine outline with a 2px offset.

## Shapes

Controls are 6px radius, panes are 8px, status marks are circles. Borders are 1px ruled lines. The error state uses a 2px dashed border; "working" uses a dashed ring; error marks use a double ring.

## Components

### Buttons
- **Shape:** 6px radius, 36px tall, 16px side padding, 14px medium text.
- **Primary:** ultramarine fill, white text; hover shifts to #3548e0.
- **Secondary:** page-white fill, ruled border, ink text. **Ghost:** transparent, tinted on hover.
- **Disabled:** 50% opacity, no pointer events.

### Inputs / Fields
- **Style:** 36px, page-white fill, 1px ruled border, 6px radius.
- **Hover:** border moves to Dot Grey.
- **Error:** 2px dashed vermilion border with `aria-invalid`.

### Switch
- 36 x 20px track; off is paper with a ruled border and an ink thumb, on is ultramarine with a white thumb.

### Panel
- Dot-grid body over page white, 8px radius, ruled border, and a paper header with a 12px bold label and mono metadata.

### Status Badge
- A 10px mark plus a mono label. Valid is a solid dot, working a dashed ring, error a double ring.

## Do's and Don'ts

### Do:
- **Do** keep the dot grid at 16px and Dot Grey (#b9c7c2); it is felt, not seen.
- **Do** reserve ultramarine for the rail, the single primary action, and focus.
- **Do** pair every state colour with a shape and a text label.
- **Do** keep the app usable by keyboard alone, with a visible focus ring.

### Don't:
- **Don't** use dark mode, glow, gradients, or glass; the notebook is light and flat.
- **Don't** use category hues as text colour or for status.
- **Don't** add shadows at rest or nested cards.
- **Don't** set mono type for labels that are not data.
