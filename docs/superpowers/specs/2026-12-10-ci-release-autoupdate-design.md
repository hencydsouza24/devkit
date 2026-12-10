# CI, Release, and Auto-Update Design

Status: implemented. Replaces the earlier GPUI-era design (custom Rust updater), which was dropped when the project moved to Tauri.

## Intent

devkit is a macOS desktop toolkit (Tauri 2 + React). Automate quality checks, publish installable builds from a version tag, and let installed apps update themselves, without an Apple Developer account.

## Goals

- CI on every push and PR to `main`.
- Pushing a `v*` tag publishes a GitHub Release with a `.dmg` for first install and signed updater artifacts.
- Installed apps check for updates on launch and can download, verify, install, and relaunch.

## Non-goals

- Windows, Linux, and Intel macOS builds (arm64 only for now).
- Apple code signing and notarization.
- Update channels, delta updates, in-app release-notes UI.

## Anti-goals

- A tag that disagrees with the app versions must never publish a release.
- An update whose signature does not verify must never be installed.
- The signing key must never enter the repository.

## Approaches considered

- **Tauri updater plugin + `tauri-action` (chosen).** Built in, signs updates with its own minisign key (no Apple account), and `tauri-action` generates `latest.json` on GitHub Releases.
- **Custom Rust updater.** The GPUI-era plan. Rejected: reimplements what the plugin does.
- **Sparkle / Homebrew cask.** Heavier or without in-app update.

## Design

### CI (`.github/workflows/ci.yml`)
Runs on push and PR to `main`, and is reusable via `workflow_call`. Two jobs: **Frontend** (ubuntu: typecheck, unit and story tests with a11y, build) and **Rust** (macOS: fmt, clippy `-D warnings`, test). Cancels superseded runs.

### Release (`.github/workflows/release.yml`)
Triggered by tag `v*`. Runs CI first, then verifies the tag equals the versions in `src-tauri/Cargo.toml` and `package.json`, then builds with `tauri-action` for `aarch64-apple-darwin`, signs updater artifacts with `TAURI_SIGNING_PRIVATE_KEY` (+ password), and publishes a non-draft release with generated notes plus `latest.json`.

### Versioning (`scripts/release.sh <version>`, `pnpm release`)
Single entry point: bumps `package.json` and `src-tauri/Cargo.toml`, refreshes the lockfile, commits, and tags. It refuses on a dirty tree, a non-`main` branch, or an existing tag. Pushing is left to the user. The Tauri config has no `version`, so Cargo is its source of truth.

### Bundling
`app` and `dmg` targets. Ad-hoc signing identity (`-`), required for arm64 builds downloaded from the internet to run. `createUpdaterArtifacts: true` produces the `.app.tar.gz` and its `.sig`.

### Updater
- Rust: `tauri-plugin-updater` (desktop only) and `tauri-plugin-process` (relaunch), with `updater:default` and `process:allow-restart` capabilities.
- Config: public key in `tauri.conf.json`, endpoint `https://github.com/hencydsouza24/devkit/releases/latest/download/latest.json`, `requireSignedVersion` on.
- Frontend: `src/lib/updater/` wraps the plugin (`updater.ts`), holds pure logic (`progress.ts`, unit-tested), and exposes a TanStack Query hook (`use-updater.ts`). `src/ui/update-banner/` is a presentational component with stories for every state. `src/app/update-notice.tsx` connects them. Outside Tauri (Storybook, browser) the check is skipped.

### Trust model
Updates are verified against the embedded public key; HTTPS to GitHub is the transport. The private key lives at `~/.tauri/devkit.key` (password in `~/.tauri/devkit.key.password`) and in GitHub Actions secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Losing it means installed apps can never be updated; back it up.

## Known limits

- The first install from the `.dmg` is ad-hoc signed, not notarized, so macOS asks the user to allow it in Privacy & Security (or `xattr -dr com.apple.quarantine /Applications/devkit.app`). Updates installed by the app itself do not trigger this.
- Releases are arm64 only.
