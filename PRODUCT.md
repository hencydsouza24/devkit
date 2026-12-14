# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary user is the author, as a personal tool first. Others may use it later if it proves good, but it is optimised for the author's own workflow. The working situation is mid-task as a software engineer: paste or open some JSON or text, transform or inspect it, copy the result out, and get back to work.

## Product Purpose
devkit is a single desktop app that bundles many small developer utilities (JSON editor, JSON diff checker, parsers, hashers, and more) in one place. Tools are added one at a time, on request. Success is that reaching for devkit is faster and safer than opening an online dev-tool website.

## Positioning
What a tab of online dev-tool websites cannot truthfully claim:
- **Fully local and private:** nothing leaves the machine, so it is safe for production payloads, tokens, and customer data.
- **Works offline:** no network is required for any core tool.
- **Fast and keyboard-first:** instant launch and a keyboard-driven common path.
- **All tools in one place:** one consistent app instead of a dozen inconsistent sites.

## Operating Context
A macOS desktop app, built with Tauri (Rust backend, React/TypeScript UI in a webview). Used alongside an editor and terminal during development work.

## Capabilities and Constraints
- Platform: macOS only for now. Windows and Linux are not planned yet.
- Implemented: JSON editor (text and tree modes, repair, lossless numbers, SQLite hot-exit library, native file dialogs and drag-drop) and Compare (live side-by-side or unified diff of text or JSON data, copy changes across, renameable tabs, saved comparisons).
- Planned: table mode, query/transform, JSON Schema, CSV, parsers, hashers. The full list is open and grows on request.
- Core tools must work without a network connection and must not send user data off the machine.
- Distribution (CI, releases, auto-update) uses GitHub Actions and Tauri's built-in updater plugin with its own signing key; there is no Apple Developer account, so builds are unsigned.

## Brand Commitments
- The product name is "devkit" and it is final.

## Evidence on Hand
None. There are no users, testimonials, benchmarks, or external proof. Future work must not fabricate any.

## Product Principles
1. Local first: no feature may require sending the user's data anywhere.
2. Speed is a feature: launch, input, and the common action path should feel instant.
3. Keyboard-first: the common path never requires the mouse.
4. One coherent toolkit: every tool shares the same shell, conventions, and behaviors; a new tool should feel like it was always there.
5. Add tools only when asked; each one is complete and polished before the next.

## Accessibility & Inclusion
No product-specific requirement established. Storybook story tests run accessibility checks (axe) on every component.
