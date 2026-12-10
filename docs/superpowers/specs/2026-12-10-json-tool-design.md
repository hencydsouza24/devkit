# JSON Editor and Compare Tool Design

Status: draft for approval, 2026-12-10. Updated after builder review and after adding the Diffchecker-style text diff.

## Intent

The first tool in devkit: a JSON editor and comparer modelled on jsoneditoronline.org, but fully local. The user pastes or opens JSON, reads and edits it as text or as a tree, repairs and formats it, compares two documents at data level, and keeps their work between sessions. It also forces the app shell, the tool registry, and the persistence layer into existence, so later tools plug into them.

Why this first: it is the tool the author reaches for most, and it exercises every foundation (shell, design system, storage, files).

## Goals

- Edit JSON in **text** mode and **tree** mode, switchable per panel, with undo/redo preserved across the switch.
- Format, compact, and repair broken JSON (comments, single quotes, trailing commas, unquoted keys, NDJSON).
- Validate: syntax errors shown inline. (JSON Schema is out of scope for this round.)
- **Compare** two documents side by side at data level: ignore whitespace and key order, detect inserted and removed array items, highlight added, removed, and changed nodes, with a summary and jump-to-difference.
- **Text diff** (modelled on diffchecker.com): a second compare view, line-based, that works on any text including invalid JSON. Side-by-side and unified layouts, word- or character-level highlighting inside changed lines, ignore whitespace, ignore case, hide unchanged lines, line wrap, per-change merge arrows that copy a change across, copy as a unified patch, and live recomputation when either side's text changes.
- **Tabs**: several documents open at once, each tab is a workspace with a left and a right panel.
- **Persistence**:
  - A local **library** (SQLite via Drizzle): documents autosave, the open tabs and their state restore on launch, documents can be named, found, renamed, and deleted.
  - **Files**: open and save `.json` files with native dialogs, drag-and-drop a file onto the window, recent files.
- Big numbers must survive: parse and write with a lossless number parser.
- Works offline. Nothing is sent anywhere.

## Non-goals

- Table mode, query/transform, JSON Schema validation, CSV import and export, color picker and timestamp renderers (planned later, one at a time; the chosen engine already supports them).
- Cloud save and sharing (conflicts with the local-first principle).
- From Diffchecker: share links, inline comments, PDF export, AI summaries, custom ignore rules, moved-block detection, syntax highlighting inside the diff, and editing text inside the diff view (merge arrows only).
- Version history and snapshots of a document.
- Command palette and global search across tools.
- Dark mode, Windows and Linux.

## Anti-goals

- Never lose the user's text: no silent overwrite of a file changed on disk, no unsaved edits discarded on close or quit (hot exit, below), and a crash must not lose more than a few seconds of work.
- Never alter numbers: `12345678901234567890` and `1.10` must round-trip unchanged.
- Never freeze the UI on a large document: heavy work is bounded or moved off the main path.
- Never network traffic for any tool function.

## Constraints

- Stack and principles from `AGENTS.md`: Tauri 2, React 19, Base UI, Tailwind tokens from `DESIGN.md`, zustand for local state, TanStack Query where data is fetched, Drizzle + SQLite for storage, pure logic separated from UI and unit-tested, Storybook stories for every design-system component, React Doctor 100.
- The visual system is fixed by `DESIGN.md` (Campus Dot-Grid, light only). The tool lives in the standard shell: rail, top bar, two dot-grid panes, status strip.
- Product principles from `PRODUCT.md`: local first, fast, keyboard-first, one coherent toolkit.
- macOS only; Tauri capability permissions must be granted explicitly for each plugin used.

## Approaches considered

- **A. Embed `vanilla-jsoneditor` behind our own adapter (chosen).** The ISC-licensed engine that jsoneditoronline.org itself runs on: text, tree, and table modes, repair, validation, search/replace, undo, large-file handling, lossless-number parser support. We write the compare engine, the shell, files, and the library. It is a large, Svelte-rendered dependency, themed through its CSS variables rather than Base UI, so it is isolated behind a `JsonEditor` component with our own props; swapping the engine later must not touch the tool.
- **B. Compose in React** (CodeMirror 6 + a React tree editor + own diff). Full control and accessibility, but more code, weaker tree editing, and table and query modes built from scratch.
- **C. Fully custom.** Most control, most work.

## Design

### Architecture

```
src/
  app/                    shell: rail, tab strip, status strip, shortcuts, providers
  app/tool-registry.ts    Tool interface + registry (id, name, category, component)
  tools/json-editor/
    logic/                pure, unit-tested: compare.ts, repair.ts, content.ts, size-policy.ts
    editor/               JsonEditor adapter around vanilla-jsoneditor (the only file importing it)
    store/                zustand: tabs, panels, compare state
    view/                 workspace, panel, compare summary, library sidebar
  lib/storage/            Drizzle schema, db client, migrations, repositories
  lib/files/              open, save, drag-drop, recent files (Tauri dialog + fs)
src-tauri/                plugins: sql, dialog, fs; permissions in capabilities
```

The shell knows only the `Tool` interface. The JSON tool registers itself; adding another tool must not edit the shell.

### The editor adapter
`JsonEditor` takes `{ content, mode, onChange, readOnly, decorate?, ariaLabel }` and hides the engine. Content is `{text}` or `{json}`; the parser is `lossless-json`. Mode switching keeps history. The engine's theme variables are set from the Campus tokens. `decorate(path, value)` returns a diff class used for compare highlighting. Each panel has a distinct `ariaLabel`.

### Compare
A pure function `compare(left, right) -> DiffResult` over parsed (lossless) values:
- Objects: compare by key, order ignored. Arrays: diff by sequence so inserts and deletes do not cascade into "everything changed" (LCS over deeply-equal items), then recurse into matched or replaced pairs.
- Each differing node is reported with its path and a kind: `added`, `removed`, `changed`.
- Numbers compare by their lossless text value; `1` and `1.0` are treated as equal only if the engine's numeric value is equal (builder to decide and test).
- Recursion depth must be bounded so deeply nested input cannot overflow the stack.

The UI shows highlights in tree mode (via `decorate`), a count summary (N added, N removed, N changed), and next/previous-difference navigation that scrolls and expands to the path. If either side is not valid JSON, compare is disabled with the reason shown, never a crash.

### Text diff
A pure `diffText(left, right, options)` produces side-by-side rows (equal, insert, remove, modify) with inline word or character chunks, plus hunks that the merge arrows address. Lines are matched with a Myers-style line diff so one inserted line does not mark everything below as changed. Options: ignore whitespace, ignore case, precision (word or character), unified or split layout, hide unchanged lines (keep 3 lines of context), wrap. CRLF and LF are treated as equal; merging preserves the destination side's line endings. `mergeHunk` copies one hunk from one side to the other and returns both new texts; the UI writes them back to the panels, which autosave like any edit. `toUnifiedPatch` returns standard unified diff text for the clipboard.

Limits: each side under 5 MB (the compare limit) and under 200,000 lines combined, else a "too large to diff as text" state. Inline highlighting on a line longer than 10,000 characters falls back to marking the whole line changed (`inlineApproximate`). The view is windowed so only visible rows are in the DOM; wrap is available only when the diff has 5,000 rows or fewer.

The compare toggle has two views, **Data** (tree, data-level) and **Text**. If Data is unavailable (invalid JSON, too large) the UI offers Text. Next and previous difference navigate hunks in the Text view.

### Tabs and documents
A **tab** is a workspace with a left panel and an optional right panel. A **panel** holds a document: `{ id, name, text, source: 'scratch' | 'library' | 'file', filePath?, dirty }`. Tab and panel state live in zustand; the tab strip supports new, close, reorder, and rename.

### Persistence: library and hot exit
Drizzle schema (SQLite) is the source of truth for tables: `documents (id, name, content, kind, source_path?, base_hash?, created_at, updated_at)` and `workspace_state (key, value)` holding the serialized tab layout. `kind` is `scratch`, `library`, or `file`. Access goes through repository functions in `lib/storage`; no SQL in views.

Hot exit model (decided): everything is persisted and closing or quitting never prompts.
- **Scratch** documents autosave to the library as "Untitled N" and appear in the library sidebar; they can be renamed (becoming ordinary library documents) or deleted.
- **File-backed** documents keep unsaved edits as a draft in `documents.content`, with `source_path` and `base_hash` (hash of the file content the draft started from). The tab shows a dirty dot while the draft differs from the file. Save writes to disk and clears the draft.
- On launch (and when the window regains focus) a file-backed document whose file changed on disk is compared with `base_hash`: if there is no draft the tab silently reloads; if there is a draft the user is asked once, "Keep my draft" or "Reload from disk".
- Autosave is debounced (about 1 s after the last edit) and flushed on tab close, blur, and window close-requested (the close handler awaits the flush before destroying the window). Documents over **10 MB** are not stored in the library; they stay file-only and the user is told once.
- On launch the tab layout and each panel's document restore. The library sidebar lists documents with search by name, rename, delete (with confirmation), and open-in-panel.

### Persistence: files
Open and Save / Save As via native dialogs for `.json` (and `.jsonl`/`.ndjson` through repair), drag-and-drop onto a panel, and a recent-files list (kept in the database). Save writes formatted or compact according to a setting, and uses the file's existing indentation when saving back where possible. Before overwriting, if the file changed on disk since it was loaded (hash mismatch), the user is asked. There are no unsaved-changes prompts on close or quit (hot exit); the only prompts are the file-changed conflict and delete confirmations.

### Shortcuts (keyboard-first)
New tab, close tab, open file, save, save as, toggle compare, switch mode, next/previous difference, focus left/right panel. All shown in the UI and registered in one place.

### Errors and states
Every state in `DESIGN.md` is covered with shape plus text: invalid JSON (error with line and column, repair offered), repaired (accept or revert), empty document, too-large-for-autosave, file changed on disk, file unreadable or not valid UTF-8, database unavailable (the app keeps working in memory and says so).

### Testing
- Unit (Vitest, node): `compare`, repair wrapper, size policy, lossless round-trip, repositories against an in-memory SQLite.
- Stories with play functions and a11y: every new design-system component (tab strip, library list item, diff summary, dialogs, etc.).
- The adapter gets one smoke story or test proving content in and out, mode switch, and decoration.
- React Doctor stays at 100; `pnpm typecheck`, `pnpm test`, CI green.

## Review focus (inputs the spec implies but does not enumerate)

- Compare with one side invalid, empty, or not an object/array (scalar roots).
- Same document in both panels (zero differences) and key-order-only differences.
- Very large documents, deeply nested documents, and arrays with thousands of items.
- Duplicate keys, a BOM, non-UTF-8 files, NDJSON, and very long strings.
- A file modified on disk while a draft exists, and hot-exit restore after a crash.

## Decisions made after review

These were settled during design review. The builder should treat them as decided unless a spike shows they are impossible.

1. **Shell scope.** Build a minimal but real shell: a 248px rail with registry-driven category groups (one tool today), the 56px top bar, and the 32px status strip. The tab strip belongs to the JSON tool, not the shell, because tabs are per-tool workspaces. No command palette.
2. **Compare behaviour.** Turning compare on reveals the right panel if hidden and switches both panels to tree mode (as jsoneditoronline.org does). Both panels stay editable. Highlights appear in tree mode only; the engine has no text-mode decoration hook. In text mode the summary and next/previous-difference still work, and jumping to a difference switches that panel to tree mode. The summary shows only when both documents are valid JSON; otherwise compare is disabled with the reason.
3. **Engine spike first.** The first implementation task is a short spike proving the engine does: undo/redo across mode switches, per-node decoration and scroll-to-path in tree mode, lossless parsing together with repair, NDJSON repair, and error line and column. Requirements may bend if an item is impossible, except the anti-goals (never alter numbers, never lose text), which must hold. If the spike fails badly, fall back to approach B and tell the user before continuing.
4. **Size limits, no worker in v1.** Open files up to 100 MB (the engine's own large-document handling applies; text mode follows the engine's 10 MB guard). Compare runs only when each side is under 5 MB, else a "too large to compare" state. Array diff is LCS bounded to 4 million cells; beyond that it falls back to index-based matching and the summary says the result is approximate. A Web Worker is a later improvement.
5. **Database in the frontend.** Drizzle runs in the webview through `tauri-plugin-sql` with the `sqlite-proxy` driver. Rust-side commands are reserved for heavy work, not CRUD.
6. **Window close.** On the macOS red button the window closes and the app quits (last window). The close-requested handler awaits the autosave flush, then closes. No prompt.
7. **File access scope.** Paths granted through the native dialog or a drag-and-drop are allowed, persisted with the persisted-scope plugin so restored file tabs can reopen without a dialog. No blanket access to the home directory.
8. **Numbers and duplicates.** Compare treats numbers as equal only when their lossless text representation is equal after trimming (so `1.10` and `1.1` are reported as changed, honouring "never alter numbers"). For duplicate object keys, the last value wins (JSON.parse behaviour) and the editor shows a warning.

9. **Text diff scope.** Include the Diffchecker features listed under Goals; the exclusions under Non-goals are decided. The diff engine is the `diff` package (jsdiff) for line, word and character differences, wrapped behind our own `diffText` so it can be replaced. Windowing uses `@tanstack/react-virtual`.

## Left to the builder

- Exact Drizzle-to-SQLite wiring (proposal: `tauri-plugin-sql` with Drizzle's `sqlite-proxy` driver, migrations generated by drizzle-kit and applied at startup).
- Which Tauri plugins and exact capability permissions are needed.
- How to map Campus tokens to the engine's CSS variables, and the bundle-size impact.
- Layout details of the tab strip, library sidebar, and compare summary within the existing design system.
- The recursion depth bound in compare.
- The default save format setting and its UI.
