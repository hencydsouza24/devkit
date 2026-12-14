<div align="center">

# devkit

**A fast, native toolkit of developer utilities in a single desktop app.**

JSON editing · diffing · parsing · hashing · and more to come

![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Platform](https://img.shields.io/badge/platform-macOS-lightgrey?logo=apple)
![Status](https://img.shields.io/badge/status-early%20development-yellow)

</div>

---

## Why

Dev utilities usually live in a dozen browser tabs of ad-hoc websites that are slow, ad-ridden, and send your data somewhere. devkit puts them in one lightweight desktop app that runs entirely on your machine.

## Status

The **JSON Editor & Compare** tool is implemented. Additional tools are added one at a time.

### Tools

- [x] JSON editor / formatter (text & tree modes, repair, lossless numbers, hot-exit library, file open/save)
- [x] JSON compare (data-level tree diff + Diffchecker-style text diff with merge & undo)
- [ ] Table mode, query/transform, JSON Schema, CSV import/export
- [ ] Parsers
- [ ] Hashers
- [ ] ...more

## JSON tool

- **Text & Tree modes:** switchable per panel with undo/redo preserved, lossless number handling (`12345678901234567890`, `1.10`), and duplicate-key warnings (last value wins).
- **Format, Compact & Repair:** repair broken JSON (comments, single quotes, trailing commas, unquoted keys, NDJSON) with an accept/revert preview.
- **Data Compare:** ignores whitespace and key order, aligns array insertions/deletions via LCS, highlights added/removed/changed nodes in tree mode, and steps through differences.
- **Text Compare:** works on any text (even invalid JSON) with Split/Unified layouts, Word/Character inline highlights, Ignore whitespace, Ignore case, Hide unchanged lines, Wrap, per-hunk merge arrows with bounded undo, and Copy unified patch.
- **Hot exit & Local Library:** open tabs, scratch documents, and unsaved file drafts autosave to SQLite (`devkit.db` in your macOS app data directory, never uploaded) and restore on relaunch. Files changed on disk prompt before overwriting or reloading.

### Shortcuts

| Shortcut (macOS) | Action |
|---|---|
| `⌘T` | New tab |
| `⌘W` | Close tab |
| `⌘O` | Open file |
| `⌘S` | Save |
| `⌘⇧S` | Save As |
| `⌘D` | Toggle compare |
| `⌘⇧D` | Switch Data / Text compare |
| `⌥↓` / `⌥↑` | Next / previous difference |
| `⌘1` / `⌘2` | Focus left / right panel |
| `⌘E` | Switch Text / Tree mode |

## Getting started

### Prerequisites

- macOS
- [Node.js](https://nodejs.org/) and [pnpm](https://pnpm.io/)
- [Rust](https://rustup.rs/) stable
- Xcode (the full app, not only the Command Line Tools)

If `xcode-select` points at the Command Line Tools, either switch it once:

```sh
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```

or prefix Rust and Tauri commands with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

### Run

```sh
git clone git@github.com:hencydsouza24/devkit.git
cd devkit
pnpm install
pnpm tauri dev
```

## Development

| Command | What it does |
|---|---|
| `pnpm tauri dev` | Run the desktop app with hot reload |
| `pnpm storybook` | Component workshop on `localhost:6006` |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Unit tests and Storybook story tests (Vitest + accessibility checks) |
| `pnpm release <version>` | Bump versions, commit and tag a release |
| `pnpm build` | Typecheck and build the frontend |

Rust checks, from `src-tauri/`: `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`.

### Releasing

```sh
pnpm release 0.2.0                  # bump versions, commit, tag
pnpm release:publish                # check, build, sign and publish from your Mac
```

`release:publish` runs the checks, builds the app, signs the updater artifacts, and publishes a GitHub Release. If your Mac is unavailable, `gh workflow run release.yml --ref v0.2.0` does it on GitHub. Installed apps pick it up on next launch. The updater signing key lives in `~/.tauri/` and in GitHub Actions secrets; back it up, because losing it means installed apps can no longer be updated.

Builds are arm64 and not notarized (no Apple Developer account), so the first install needs an extra step: open **System Settings → Privacy & Security** and allow devkit, or run `xattr -dr com.apple.quarantine /Applications/devkit.app`. Updates made from inside the app do not need it.

### Architecture

Each tool is a self-contained folder that plugs into a shared registry, so adding one never touches the others. Core logic (format, diff, hash, parse) is pure and unit-tested; the React view is a thin layer on top, and native/heavy work lives in Rust behind Tauri commands.

```
src/
  app/               shell: providers, layout, tool registry, status strip
  tools/json-editor/ logic (pure) + editor adapter + stores + view
  ui/                design-system components, built on Base UI
  lib/               storage (Drizzle + SQLite), files, shortcuts, updater, http
  styles/            Tailwind entry + design tokens
src-tauri/           Rust backend, Tauri plugins, capabilities
```

See [`AGENTS.md`](AGENTS.md) for the engineering principles.

## Built with

- [Tauri 2](https://tauri.app/) and [React](https://react.dev/) + [Vite](https://vite.dev/)
- [Base UI](https://base-ui.com/) and [Tailwind CSS](https://tailwindcss.com/)
- [Storybook](https://storybook.js.org/)
- [Drizzle ORM](https://orm.drizzle.team/) + SQLite
- [Zustand](https://zustand.docs.pmnd.rs/), [TanStack Query](https://tanstack.com/query) and [axios](https://axios-http.com/)
