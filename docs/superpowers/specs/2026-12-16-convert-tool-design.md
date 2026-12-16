# Convert tool: VERT feature parity

Date: 2026-12-16. Status: draft, awaiting approval.

## Intent

A fourth devkit tool, **Convert**, that does what https://github.com/VERT-sh/VERT (vert.sh) does, as a native Mac tool. Hency's words: "one to one conversion of vertsh features to dev kit". Files never leave the Mac.

## Goals

Feature parity with VERT's local converter. VERT is the reference for behaviour and for the exact format lists (`src/lib/converters/**`, read at build time of each phase; input/output direction per format follows VERT's `FormatInfo(name, from, to)` tables, minus anything the chosen engine cannot do, which is listed in the PR).

| Area | What the user gets |
|---|---|
| Intake | Drop or pick many files. Category (image, audio, video, document, archive) shown per file. Optional detection of the real format from file contents. |
| Output choice | Searchable format picker grouped by category, per file, plus "Set all to". Cross-category where VERT allows it (video to audio, audio to video). Unavailable targets are disabled with the reason. |
| Images | VERT's ImageMagick and libvips format set, RAW input, animated images (incl. to individual frames as ZIP), raster to SVG vectorizing (black & white / poster / photo, optimize). |
| Audio | VERT's ffmpeg audio set, MIDI family to MIDI family, soundfont to soundfont (sf2, sf3, sfogg, dls). VERT does not render MIDI to audio, so neither do we. |
| Video | VERT's video container set, to other video, to animated formats, to audio. |
| Documents | VERT's pandoc format set. |
| Archives | Same three paths as VERT: a zip whose files all belong to one engine stays one queue item and converts to a zip; a zip of same-format images can become one video (FPS, transparency); a mixed zip is exploded into separate items. DASH media converts locally with ffmpeg (VERT needs vertd for this). Failure report file for files that did not convert. A queue item can therefore be one file or a composite job, from phase 1. |
| Per-file and all-files settings | Image: width, height, resize mode, quality, colour depth, colour space, transparency, single size. Audio: bitrate, sample rate, channels. Video: speed preset, fps, resolution, video/audio bitrate, video/audio codec, sample rate, channels. All: keep or remove metadata. Choice of engine only where two really overlap (animated formats: ffmpeg or ImageMagick; video encoding: VideoToolbox or software). |
| Queue | Convert one, convert all, per-file progress, stop all, clear (all / completed / failed), remove file, offer the other engine when one fails and an overlap exists. |
| Output | Save one; save all to a folder; save all as a ZIP. Source files are never modified or overwritten; a name clash gets a numeric suffix. |
| Defaults (in devkit Settings) | File name template (%name% %extension% %datetime% %date% %time% %unix%), default target format per category, metadata keep/remove, default quality per category, file type detection on/off, engine management (installed, size, download, delete). |

## Non-goals

- vertd and its server settings. Native ffmpeg does that job locally.
- Website-only features: analytics, privacy page, about/donate/sponsors, service worker and cache pages, debug page, translations, VERT's own theme and effects. A failed file exposes its engine log with a copy button, which replaces the debug page.
- Looking like VERT. It uses devkit's design system (DESIGN.md, Ember).
- Windows, Linux.

## Anti-goals

- Making the base app heavy. Someone who never opens Convert should not pay for it (no engine in the app bundle, tool code lazy loaded).
- Any file or filename leaving the machine.
- Overwriting or deleting a user's file.
- A conversion that reports success and produced an empty or unreadable file.

## Constraints

- devkit: Tauri 2 + React 19, rules in CLAUDE.md (self-contained tool folder in `src/tools/convert/`, pure logic separated from UI, Rust for native work, Base UI + tokens, stories for every UI component, lucide icons).
- **No VERT source code is copied.** VERT is AGPL-3.0; devkit is not. Behaviour and format lists are the reference; implementation is our own.
- ffmpeg and pandoc are GPL programs. devkit downloads them and runs them as separate processes; it does not link or bundle them.
- App is not notarized today.

## Approaches

1. **Native engines (picked by Hency).** ffmpeg and pandoc downloaded on first use and run from Rust; ImageMagick as wasm for images. Fast video, no size limit on audio/video, no server. Risk: finding trustworthy arm64 macOS binaries that run when downloaded by an unnotarized app.
2. Same wasm engines as VERT in the webview. Closest to VERT, but slow video, webview memory limits, big app, and bundling GPL wasm.
3. Homebrew-installed tools. Least work, broken for anyone without brew.

## Decided by Hency

- Parity with VERT's features.
- Approach 1.

## Design (my calls, correct any)

- **Engines**

| Job | Engine | How it arrives |
|---|---|---|
| Audio, video, animated video | ffmpeg + ffprobe, native arm64 | Downloaded on first use to the app data dir. A third-party static build (ffmpeg.org ships no macOS binary), with URL, version and SHA-256 pinned in the source and refused on mismatch. devkit does not re-host it (re-hosting makes devkit a GPL distributor). If the URL dies, an ffmpeg already on the Mac is used and the error says so. Phase 0 picks the build and records which codecs it has. |
| Documents | pandoc, official arm64 release | Same. |
| Images | `@imagemagick/magick-wasm` in a web worker | Downloaded on first use, same pinning. No separate libvips: it is a speed optimisation in VERT, add only if ImageMagick misses formats or is too slow. |
| Raster to SVG | `@neplex/vectorizer` (wasm) or native Rust `vtracer` | Builder picks whichever is smaller to integrate. |
| MIDI, soundfonts | `spessasynth_core` in a web worker | npm dependency, lazy chunk. |
| ZIP | `fflate` or Rust `zip` | Builder's call. |

- **Boundary.** One `Engine` interface: formats it reads and writes, settings it supports, `convert(job, onProgress, signal)`. Format routing, argument building and file naming are pure, unit-tested TypeScript. Adding an engine touches no other engine.
- **Rust.** Commands for: engine install/verify/remove, run an allowlisted engine with an argument array (never a shell string; the webview cannot choose the executable), stream progress, kill on cancel. Output is written to a temp dir and moved into place only on success.
- **Concurrency.** One video job at a time, a few image/audio/document jobs in parallel.
- **State.** Queue is in memory and cleared on quit, like VERT. Defaults persist in devkit's existing settings storage.

## Phases

Each phase is usable and releasable on its own.

0. **Proof.** Download pinned ffmpeg and pandoc from inside a release build of devkit and run them. If macOS blocks this, stop and come back to Hency before building more.
1. Convert tool shell + queue + output + images.
2. Audio and video with their settings, cross-category.
3. Documents.
4. Archives, image sequences, DASH.
5. Vectorizer, MIDI, soundfonts.
6. Settings page defaults and engine management; parity pass against VERT's format tables.

## Verification

- Unit tests for routing, argument building, naming.
- Story tests for UI states.
- Per phase, real conversions on this Mac of sample files through the built app, with outputs checked by an independent reader (ffprobe, `file`, re-opening). Mocked tests do not count as proof a format works. Formats that were listed but not tried are reported as untried.

## Left to the builder

Exact screen layout within DESIGN.md, internal file split, library choices marked above, parallelism limits, progress parsing.
