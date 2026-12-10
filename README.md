<div align="center">

# devkit

**A fast, native toolkit of developer utilities in a single desktop app.**

JSON editing · diffing · parsing · hashing · and more to come

![Rust](https://img.shields.io/badge/Rust-2024-orange?logo=rust)
![GPUI](https://img.shields.io/badge/UI-GPUI-blue)
![Platform](https://img.shields.io/badge/platform-macOS-lightgrey?logo=apple)
![Status](https://img.shields.io/badge/status-early%20development-yellow)

</div>

---

## Why

Dev utilities usually live in a dozen browser tabs of ad-hoc websites that are slow, ad-ridden, and send your data somewhere. devkit puts them in one GPU-rendered native app that runs entirely on your machine.

## Status

Early development. Right now the app opens a window and nothing else. Tools are added one at a time.

### Planned tools

- [ ] JSON editor / formatter
- [ ] JSON diff
- [ ] Parsers
- [ ] Hashers
- [ ] ...more

## Getting started

### Prerequisites

- macOS (Apple Silicon)
- [Rust](https://rustup.rs/) stable
- Xcode.app and its Metal Toolchain:
  ```sh
  xcodebuild -downloadComponent MetalToolchain
  ```

If `xcode-select` points at the Command Line Tools, either switch it once:

```sh
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```

or prefix commands with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

### Run

```sh
git clone git@github.com:hencydsouza24/devkit.git
cd devkit
cargo run
```

## Development

Before pushing, make sure these pass:

```sh
cargo fmt --check
cargo clippy -- -D warnings
cargo test
cargo build
```

### Architecture

Each tool is a self-contained module that plugs into a shared registry, so adding one never touches the others. Core logic (format, diff, hash, parse) is pure and unit-tested, with the GPUI view as a thin layer on top.

```
src/
  main.rs            app bootstrap
  app/               shell: window, navigation, tool registry
  tools/<tool>/      logic.rs (pure) + view.rs (GPUI)
  ui/                shared components
```

This is the target layout, not what exists today. See [`AGENTS.md`](AGENTS.md) for the engineering principles and [`docs/superpowers/specs`](docs/superpowers/specs) for design docs.

## Built with

- [Rust](https://www.rust-lang.org/)
- [GPUI](https://gpui.rs/), the GPU-accelerated UI framework from the creators of Zed
