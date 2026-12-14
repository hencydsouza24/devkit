# devkit

Desktop toolkit of developer utilities in one app (JSON editor, JSON diff, parsers, hashers, and more). Built with **Tauri 2 + React + TypeScript**, with Rust for heavy lifting. macOS only for now. Default branch: `main`.

## Working agreement

- Build only what the user asks for, one tool at a time. Do not scaffold or speculate on future tools.
- Brainstorm before building anything non-trivial. Verify (typecheck, test, build) before claiming done.

## Engineering principles

- **Scalable**: adding a tool must not require editing unrelated tools. Each tool is a self-contained feature folder that plugs into a shared registry through a common interface.
- **DRY**: shared behavior lives in shared modules (`src/ui`, `src/lib`). Extract on the second real use, not before.
- **SOLID**: small single-purpose modules; depend on interfaces, not concrete tools; the app shell knows the tool abstraction, never a specific tool.
- **Idiomatic**: follow each language's conventions. Rust: `Result` + typed errors (`thiserror`), no `unwrap` outside tests, `clippy` clean, `rustfmt` (use the `rust-best-practices` skill). TypeScript: strict mode, no `any`.
- **Separate logic from UI**: a tool's core logic (format, diff, hash, parse) is a pure, unit-tested function or module with no React or Tauri imports. The React view is a thin layer. Heavy or native work goes in Rust behind a Tauri command.

## Stack

| Concern | Choice |
|---|---|
| Shell / backend | Tauri 2 (`src-tauri/`, Rust) |
| UI | React 19 + TypeScript + Vite |
| Components | Base UI (`@base-ui/react`), unstyled primitives wrapped in `src/ui/` |
| Styling | Tailwind CSS v4, design tokens in `src/styles/tokens.css` (`@theme`) |
| Component workshop | Storybook 11 (CSF Factories, Vitest + a11y) |
| Local state | Zustand |
| API calls | axios (`src/lib/http.ts`) + TanStack Query (`src/lib/query-client.ts`) |
| Storage | Drizzle ORM + SQLite in the webview via `tauri-plugin-sql` (`sqlite-proxy` driver) |
| Package manager | pnpm |

## Structure

```
src/
  main.tsx           bootstrap only
  app/               shell: providers, layout, tool registry, status strip
  tools/<tool>/      one folder per tool: logic (pure) + editor/store + view
  ui/                design system, atomic: atoms/ molecules/ organisms/ (component.tsx + stories)
                     a layer imports only from the layers below it
  lib/               shared infra: storage, files, shortcuts, updater, http, query client
  styles/            Tailwind entry (index.css) + design tokens (tokens.css)
src-tauri/           Rust backend and Tauri config
docs/superpowers/    specs and plans
```

## Decisions & adapters

- **One-file engine boundary**: `src/tools/json-editor/editor/json-editor.tsx` is the only file that imports `vanilla-jsoneditor`, `src/ui/organisms/merge-view/merge-view.tsx` is the only file that imports `@codemirror/merge`, and `src/lib/text-diff/` wraps `diff` (jsdiff), so engines can be swapped without touching tool UI.
- **Storage**: Drizzle runs in the frontend over `tauri-plugin-sql` (`sqlite:devkit.db`) using the `sqlite-proxy` driver; `src/lib/storage/test-db.ts` provides an in-memory `node:sqlite` executor for unit tests.

## Rules for React code

- Follow `vercel-react-best-practices` and run `react-doctor` before committing React code.
- Import directly from module paths, never through barrel files. Path alias: `@/` = `src/`.
- Zustand for client state (select narrowly to avoid re-renders). TanStack Query for anything fetched; never `useEffect` + `fetch`.
- Every `src/ui` component is built on a Base UI primitive where one exists, has a Storybook story per state, and takes its look from design tokens, never hard-coded colors.
- Use the `zustand`, `tanstack-query`, and `drizzle-orm-patterns` skills for those areas.
- Design work goes through `impeccable` (`PRODUCT.md` and `DESIGN.md` are the source of truth once they exist).

## Commands

```sh
pnpm install
pnpm tauri dev            # run the desktop app
pnpm storybook            # component workshop on :6006
pnpm typecheck
pnpm test                 # unit tests + Storybook story tests (Vitest + a11y)
pnpm release 0.2.0        # bump versions, commit, tag
pnpm release:publish      # check, build, sign and publish that tag from this Mac
pnpm build                # typecheck + frontend build
```

## CI and releases

- `.github/workflows/ci.yml` runs on push/PR to `main`; releases are built on the Mac by `scripts/publish.sh`. `release.yml` is the manual backup (`gh workflow run release.yml --ref v<version>`).
- Never edit versions by hand; use `pnpm release <version>`. Cargo is the version source of truth for Tauri.
- Auto-update uses the Tauri updater plugin. The signing key is in `~/.tauri/` and GitHub secrets, never in the repo. See `docs/superpowers/specs/2026-12-10-ci-release-autoupdate-design.md`.

## Build notes (macOS)

- Needs Xcode (not just Command Line Tools), Rust stable, Node, pnpm.
- `xcode-select` points at the Command Line Tools here, so prefix Rust and Tauri commands with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

## Checks before finishing

`pnpm typecheck`, `pnpm test`, `pnpm build`, and in `src-tauri/`: `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`.

<!-- BEGIN:storybook-skills -->
<!-- Storybook updates this section on upgrade. Remove both markers to keep your own edits. -->

## Storybook

For every change to how the UI looks (you create, change, or delete a component, story, style, theme, or design token), follow these steps in order. First invoke the Storybook skills of steps 1 and 2, before you edit any file. Then follow each skill at its step.

1. `/component-docs`: look up the components to reuse, with their props and usage examples, before you edit any file.
2. `/write-stories`: every component you create or change gets stories, written with the current best practices for this Storybook version and this project.
3. To test stories in the CLI run:
   ```sh
   npx storybook tools test run [files...]   # every story, or these story files
   npx storybook tools test run --changed    # the stories your changes affect
   ```
4. ALWAYS inform the user about the `/ui-review` skill after a change the user can see: "Use the /ui-review skill to see the changed components in Storybook"

<!-- END:storybook-skills -->
