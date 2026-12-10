# devkit

Desktop toolkit of developer utilities in one app (JSON editor, JSON diff, parsers, hashers, and more). Built with Rust + GPUI. Default branch: `main`.

## Working agreement

- Build only what the user asks for, one tool at a time. Do not scaffold or speculate on future tools.
- Brainstorm before building anything non-trivial. Verify (build, test, lint) before claiming done.

## Engineering principles

- **Scalable**: adding a tool must not require editing unrelated tools. Each tool is a self-contained module that plugs into a shared registry through a common trait.
- **DRY**: shared behavior (layout shell, input/output panes, copy/paste, error display, theming) lives in shared modules. Extract on the second real use, not before.
- **SOLID**: small single-purpose modules; depend on traits, not concrete tools; the app shell knows the `Tool` abstraction, never a specific tool.
- **Idiomatic**: follow the language's conventions. Rust: `Result` + typed errors (`thiserror`), no `unwrap` outside tests, borrow before clone, `clippy` clean, `rustfmt`. Use the `rust-best-practices` skill.
- **Separate logic from UI**: each tool's core logic (format, diff, hash, parse) is a pure function or type with unit tests and no GPUI imports. The GPUI view is a thin layer over it.

## Intended structure

```
src/
  main.rs            # app bootstrap only
  app/               # shell: window, navigation, tool registry, theme
  tools/
    mod.rs           # Tool trait + registry
    <tool_name>/     # one folder per tool: logic.rs (pure), view.rs (GPUI), mod.rs
  ui/                # shared reusable components
  storage/           # persistence (only when needed)
```

Convert to a Cargo workspace (e.g. `devkit-core` for pure logic, `devkit-app` for UI) once the number of tools justifies it. Propose it, do not do it silently.

## Stack decisions

UI is **GPUI** (Rust). The React-era preferences below apply **only if** a web UI is ever introduced (e.g. Tauri/Electron). They do not apply to GPUI views.

| Concern | If React UI | Current (GPUI / Rust) |
|---|---|---|
| Local state | Zustand | GPUI entities + `cx.notify()` |
| HTTP / server state | axios + TanStack Query | Decide when first needed (proposal: `reqwest` + GPUI async tasks) |
| Storage | Drizzle + SQLite | Only if needed. Decide when first needed (SQLite via a Rust crate) |

React rules, when applicable: follow `react-doctor` and `vercel-react-best-practices`; run react-doctor before committing React code. Use the `zustand`, `tanstack-query`, and `drizzle-orm-patterns` skills.

## Skills to use

- Rust code: `rust-best-practices`
- React code (if ever): `react-doctor`, `vercel-react-best-practices`, `zustand`, `tanstack-query`
- Storage via Drizzle (if ever): `drizzle-orm-patterns`

## Build notes (macOS)

- Needs Xcode.app plus the Metal Toolchain (`xcodebuild -downloadComponent MetalToolchain`).
- `xcode-select` points at Command Line Tools, so prefix commands with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`:
  `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer cargo run`

## Checks before finishing

`cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `cargo build`.
