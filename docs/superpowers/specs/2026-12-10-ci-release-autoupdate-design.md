# CI, Release, and Auto-Update Design

Status: SUPERSEDED on 2026-12-10. The project moved from GPUI to Tauri + React, so the custom in-app updater (approach A) is replaced by Tauri's built-in updater plugin. CI, release, and bundling goals still stand. A new design will follow.

## Intent

devkit is a macOS desktop toolkit built with Rust + GPUI. The user wants automated quality checks, tagged releases that publish installable builds, and in-app auto-update, without an Apple Developer account.

## Goals

- CI on every push and PR to `main`.
- Pushing a `v*` tag publishes a GitHub Release with a `.dmg` (first install) and a `.zip` (updater payload), each with a SHA-256 file.
- The app checks for updates on launch and can download, verify, swap, and relaunch itself.

## Non-goals

- Windows and Linux builds.
- Intel (x86_64) builds. arm64 only; add to the build matrix on request.
- Apple code signing and notarization.
- Sparkle or Homebrew distribution.
- Delta updates, update channels, in-app release-notes UI.

## Anti-goals

- Updates must not trigger a Gatekeeper warning on an already-installed app.
- A tag whose version disagrees with `Cargo.toml` must never publish a release.
- Updater logic must not be coupled to GPUI or to any specific tool.

## Constraints

- Repo `hencydsouza24/devkit` is public: free macOS runners and unauthenticated GitHub API calls.
- Metal shader compilation needs Xcode and the Metal Toolchain; the runner may need `xcodebuild -downloadComponent MetalToolchain`.
- Principles from `AGENTS.md` apply: scalable, DRY, SOLID, idiomatic; pure logic separated from UI; `cargo fmt --check`, `clippy -D warnings`, `test`, `build` pass.
- Unsigned app: users get a one-time Gatekeeper warning on first install from the `.dmg` (right-click Open, or `xattr -dr com.apple.quarantine`).

## Approaches considered

- **A. In-app Rust updater (chosen).** Queries the GitHub Releases API, downloads the zip itself (no quarantine flag), verifies SHA-256, swaps the bundle, relaunches. Full control, no extra framework, no Apple account needed.
- **B. Sparkle.** Mature, but needs a bundled Objective-C framework, a GPUI bridge, EdDSA keys, and an appcast. Too heavy.
- **C. Homebrew cask only.** Trivial, but no in-app update.

## Design

### CI (`.github/workflows/ci.yml`)
Triggers: push and PR to `main`. Runner: macOS (arm64). Steps: checkout, ensure Metal Toolchain, Rust toolchain, cargo cache, `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `cargo build`.

### Release (`.github/workflows/release.yml`)
Trigger: tag `v*`. Steps: verify tag equals `Cargo.toml` version (fail otherwise), release build, run `scripts/bundle-macos.sh`, create the GitHub Release with auto-generated notes and upload `Devkit-<version>-aarch64.dmg`, `Devkit-<version>-aarch64.zip`, and a `.sha256` for each.

### Bundling (`scripts/bundle-macos.sh`)
Single script used by CI and runnable locally. Builds `Devkit.app` (Info.plist with name, bundle id, version from `Cargo.toml`, icon), ad-hoc signs it (`codesign -s -`, required for arm64 to run), and produces the dmg, zip, and checksums.

### Updater (`src/app/updater/`)
Behind an `Updater`-style trait so the shell depends on the abstraction. Split into:
- Pure, unit-tested: semantic version comparison, release-asset selection (arm64 zip + matching `.sha256`), checksum verification, parsing the Releases API response.
- Thin I/O: fetch latest release, download, swap `.app`, relaunch.

Flow: on launch, fetch latest release; if newer than the running version, expose "update available" state to the UI; on user action, download zip, verify SHA-256, extract, atomically replace the running bundle, relaunch. Any failure leaves the current install untouched and is surfaced as a typed error. The HTTP client must fit GPUI's async model; this settles the "HTTP: decide when first needed" item in `AGENTS.md`.

### Trust model
SHA-256 protects against corruption. Authenticity rests on HTTPS to the user's GitHub repo; it is not a substitute for signing.

## Left to the builder

- Choice of HTTP client and async integration with GPUI (record the decision in `AGENTS.md`).
- Update UI placement and wording (minimal banner/button is enough).
- Bundle id, app icon source, check frequency beyond launch.
- Whether the Metal Toolchain step is needed on the runner (verify in CI).
- Whether to remove an old bundle backup after a successful relaunch.
