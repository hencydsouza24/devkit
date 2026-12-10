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

Early development. The app shell, design-system foundations and Storybook are in place; tools are added one at a time.

### Planned tools

- [ ] JSON editor / formatter
- [ ] JSON diff
- [ ] Parsers
- [ ] Hashers
- [ ] ...more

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
git push origin main v0.2.0         # CI runs, then the release is built and published
```

Pushing a `v*` tag builds the app, signs the updater artifacts, and publishes a GitHub Release. Installed apps pick it up on next launch. The updater signing key lives in `~/.tauri/` and in GitHub Actions secrets; back it up, because losing it means installed apps can no longer be updated.

Builds are arm64 and not notarized (no Apple Developer account), so the first install needs an extra step: open **System Settings → Privacy & Security** and allow devkit, or run `xattr -dr com.apple.quarantine /Applications/devkit.app`. Updates made from inside the app do not need it.

### Architecture

Each tool is a self-contained folder that plugs into a shared registry, so adding one never touches the others. Core logic (format, diff, hash, parse) is pure and unit-tested; the React view is a thin layer on top, and heavy work lives in Rust behind Tauri commands.

```
src/
  app/               shell: providers, layout, tool registry
  tools/<tool>/      logic (pure) + view + store
  ui/                design-system components, built on Base UI
  lib/               http client, query client
  styles/            Tailwind entry + design tokens
src-tauri/           Rust backend and Tauri config
```

`tools/` is created with the first tool. See [`AGENTS.md`](AGENTS.md) for the engineering principles.

## Built with

- [Tauri 2](https://tauri.app/) and [React](https://react.dev/) + [Vite](https://vite.dev/)
- [Base UI](https://base-ui.com/) and [Tailwind CSS](https://tailwindcss.com/)
- [Storybook](https://storybook.js.org/)
- [Zustand](https://zustand.docs.pmnd.rs/), [TanStack Query](https://tanstack.com/query) and [axios](https://axios-http.com/)
