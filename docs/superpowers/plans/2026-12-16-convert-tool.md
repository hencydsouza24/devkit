# Convert Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fourth devkit tool, Convert, with feature parity to VERT's local file converter, running natively on macOS.

**Architecture:** `src/tools/convert/` holds pure logic (formats, routing, naming, argument building), engine adapters behind one `Engine` interface, a Zustand queue and a thin React view. Rust owns engine download/verify and process execution; wasm/JS engines run in web workers. Engines are fetched on first use, nothing is bundled.

**Tech Stack:** Tauri 2, Rust (system `curl`, `ditto`, `shasum`; no HTTP crate), React 19, Zustand, Base UI, `@imagemagick/magick-wasm` 0.0.47, `spessasynth_core` 4.4.16, `@neplex/vectorizer` 0.1.0, `fflate`.

**Spec:** `docs/superpowers/specs/2026-12-16-convert-tool-design.md`

## Global Constraints

- Branch `feat/convert`. Commit per task. No merge or release without Hency's word.
- No VERT source code copied (AGPL-3.0). Format names and directions are facts; implementation is ours.
- No engine in the app bundle; tool code is lazy loaded.
- No file or filename leaves the machine. ffmpeg always runs with `-protocol_whitelist file,pipe,crypto,data`, pandoc with `--sandbox`.
- Source files are never modified or overwritten. Name clash: `name (1).ext`.
- Success requires exit 0 and a non-empty output file.
- TypeScript strict, no `any`, no barrels, `@/` alias. Rust: typed errors, no `unwrap` outside tests, clippy clean.
- Every new or changed UI component: `component-docs` + `write-stories` skills first, stories with tokens-only styling, lucide icons.
- Checks run directly (no gg lock in this repo). Rust commands prefixed with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

## Review Focus

1. Paths with spaces, unicode, or a leading `-`: convert normally, never parsed as a flag. (Task 1 args, Task 3)
2. Stop during a running video job: process dies, no partial file in the destination. (Task 1, Task 4)
3. Offline on first use or checksum mismatch: clear error, nothing half-installed, retry works. (Task 1)
4. Zip entries with `../` or absolute paths: skipped, nothing written outside the temp dir. (Task 6)
5. Two inputs with the same output name in "save all": both saved, second suffixed. (Task 2)

---

### Task 1: Engine install and run in Rust (the proof; stop if it fails)

**Files:** Create `src-tauri/src/engines/{mod.rs,catalog.rs,install.rs,run.rs}`; modify `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`.

**Interfaces — Produces** (Tauri commands):
- `engine_status() -> Vec<EngineStatus{id, installed, size_bytes}>`, ids `ffmpeg`, `pandoc`, `magick`
- `engine_install(id) -> ()`, `engine_remove(id) -> ()`
- `engine_asset(id) -> tauri::ipc::Response` (bytes of a wasm asset)
- `engine_run(job: {id, program: "ffmpeg"|"ffprobe"|"pandoc", input: String, output_name: String, args: Vec<String>}, on_event: Channel<String>) -> RunResult{output_path, stdout}`; args use the placeholders `{input}` and `{output}`, substituted by Rust
- `engine_cancel(job_id)`

Pins: ffmpeg and ffprobe 8.1.2 from `https://ffmpeg.martin-riedl.de/download/macos/arm64/1783011502_8.1.2/{ffmpeg,ffprobe}.zip`; pandoc 3.14 from the official `pandoc-3.14-arm64-macOS.zip` (sha256 `58d6593884fec9d4424b641b92503c316d9c36decb2891ff8d73ae74dd3b6304`); magick.wasm from the npm 0.0.47 package on jsDelivr. SHA-256 of each recorded in `catalog.rs`.

- [ ] Failing tests: `rejects_checksum_mismatch` (bad file => Err, install dir absent), `substitutes_placeholders_as_single_args` (input `-a b.mp4` => one absolute argv item), `rejects_output_name_with_separator` (`../x` => Err), `cancel_kills_child`.
- [ ] Implement; `cargo test`, `cargo clippy -- -D warnings` green.
- [ ] Live proof, `#[ignore]` test `live_install_and_run`: real download of each pin into a temp dir, run `-version` / `--version`, convert a generated wav to mp3. Record ffmpeg's encoder list. **If a binary will not run, stop and report to Hency.**
- [ ] Commit `feat(convert): download and run conversion engines`.

### Task 2: Formats, routing, naming (pure)

**Files:** Create `src/tools/convert/logic/{formats.ts,routing.ts,naming.ts}` + `.test.ts` each.

**Produces:**
- `type Category = "image"|"audio"|"video"|"document"|"archive"`, `type EngineId = "magick"|"ffmpeg"|"pandoc"|"vectorizer"|"midi"`
- `FORMATS: readonly {ext: string; category: Category; engine: EngineId; read: boolean; write: boolean}[]`
- `targetsFor(ext: string): {ext: string; category: Category; engines: EngineId[]}[]`
- `outputName(template: string, sourceName: string, targetExt: string, now: Date): string`
- `dedupe(name: string, taken: ReadonlySet<string>): string`

- [ ] Failing tests: `targetsFor("mp4")` contains `mp3` and `gif`; `targetsFor("mp3")` contains `mp4`; `targetsFor("docx")` contains `md`, not `png`; `targetsFor("mid")` excludes `mp3`; `outputName("%name%_%date%","a.b.png","webp",2026-12-16) === "a.b_2026-12-16.webp"`; template containing `/` yields no `/`; `dedupe("a.png", {"a.png"}) === "a (1).png"`.
- [ ] Implement, green, commit `feat(convert): format tables, routing and output naming`.

### Task 3: Tool shell, queue, images

**Files:** Create `src/tools/convert/{tool.ts,index.tsx}`, `engines/{engine.ts,magick.ts,magick.worker.ts}`, `store/queue.ts` + test, `view/*` + stories, `src/ui/molecules/format-picker/*` + stories; modify `src/app/tools.ts`, `src-tauri/tauri.conf.json` (CSP `'wasm-unsafe-eval'`, `worker-src 'self' blob:`), `src-tauri/capabilities/desktop.json` as needed.

**Produces:**
- `interface Engine { id: EngineId; convert(job: Job, onProgress: (p: number|null) => void, signal: AbortSignal): Promise<Output[]> }`
- `Job = {input: string; kind: "file"|"archive"; target: string; settings: Settings}`; `Output = {tempPath: string; name: string}`
- `createQueue(engines: Record<EngineId, Engine>)` with `add/setTarget/setAllTargets/convert/convertAll/stopAll/remove/clear("all"|"done"|"failed")`; item status `idle|running|done|failed`

- [ ] Failing unit tests with fake engines: convertAll runs video jobs one at a time and others at most 3 at once; stopAll aborts and leaves items `idle`; empty output marks `failed`; `clear("failed")` keeps done items.
- [ ] Implement queue, magick engine, view (drop zone, rows, picker, convert all, save / save all to folder / save as zip, first-use download prompt). Story per state: empty, queued, running, done, failed, engine missing.
- [ ] Live: in a release build convert png→webp, heic→jpg, one RAW→png; check outputs with `file`.
- [ ] Commit `feat(convert): convert tool with image conversion`.

### Task 4: Audio and video

**Files:** Create `logic/ffmpeg-args.ts` + test, `logic/settings.ts`, `engines/ffmpeg.ts`, `view/settings-dialog.tsx` + stories.

**Produces:** `ffmpegArgs(sourceExt: string, targetExt: string, s: Settings): string[]`; `type Settings` with the spec's image, audio, video fields plus `metadata: "keep"|"remove"`, all optional except metadata.

- [ ] Failing tests: audio bitrate 192 => `-b:a 192k`; remove metadata => `-map_metadata -1`; mp3 target from mp4 => `-vn`; gif target => `palettegen` filter; audio→mp4 produces a video stream; VideoToolbox choice => `h264_videotoolbox`; every result contains the protocol whitelist.
- [ ] Implement with progress from `-progress pipe:1` against ffprobe duration.
- [ ] Live: mp4→webm, mp4→mp3, mov→gif, wav→flac, verified with ffprobe; stop a long job and confirm no output file.
- [ ] Commit `feat(convert): audio and video conversion`.

### Task 5: Documents

**Files:** Create `logic/pandoc-args.ts` + test, `engines/pandoc.ts`.

**Produces:** `pandocArgs(sourceExt: string, targetExt: string): string[]`

- [ ] Failing tests: `md→docx` contains `--sandbox`, `--from=markdown`, `--to=docx`; `typ` maps to `typst`; `tex` to `latex`; `adoc` to `asciidoc`.
- [ ] Implement; live: md→docx, docx→html, md→epub.
- [ ] Commit `feat(convert): document conversion`.

### Task 6: Archives, image sequences, DASH

**Files:** Create `logic/archive.ts` + test, `engines/archive.ts`; extend queue and view for composite items.

**Produces:** `classifyZip(entries: string[]): {kind: "single-engine"; engine: EngineId} | {kind: "sequence"; ext: string} | {kind: "dash"; manifest: string} | {kind: "mixed"}`; `safeEntries(entries: string[]): string[]`

- [ ] Failing tests: `["a.png","b.png"]` => sequence png; `["a.png","b.jpg"]` => single-engine magick; `["a.png","b.mp3"]` => mixed; `["x.mpd","1.m4s"]` => dash; `safeEntries(["../e","/etc/x","ok.png","__MACOSX/a"]) == ["ok.png"]`.
- [ ] Implement, including sequence→video (fps, transparency), animation→frames zip, failure report file.
- [ ] Live: each of the four zip kinds once. Commit `feat(convert): archives, image sequences and DASH`.

### Task 7: SVG vectorizing, MIDI, soundfonts

**Files:** Create `engines/{vectorizer.ts,midi.ts}` + workers.

- [ ] Failing tests: routing sends `png→svg` to `vectorizer`, `sf2→sf3` to `midi`.
- [ ] Implement as lazy worker chunks. Vectorizer options: `bw|poster|photo`, optimize on/off.
- [ ] Live: png→svg renders; mid→rmi and sf2→dls re-open. If no real sample exists for a format, report it as untried.
- [ ] Commit `feat(convert): vectorizing, MIDI and soundfont conversion`.

### Task 8: Settings, content detection, parity pass

**Files:** Create `store/defaults.ts`, `view/convert-settings.tsx` + stories, `logic/detect.ts` + test; modify `src/app/settings/settings-page.tsx` (render settings sections contributed through an optional `Tool.settings` component, so the shell stays tool-agnostic), `src/app/tool-registry.ts`, `DESIGN.md` if new patterns appear.

- [ ] Failing tests: `detectExt(bytes)` returns `png` for a PNG header named `.jpg`; queue uses the per-category default target when set.
- [ ] Implement template, default targets, metadata default, quality defaults, detection toggle, engine management.
- [ ] Parity pass: diff `FORMATS` against VERT's tables; list every gap with its reason in `docs/superpowers/specs/2026-12-16-convert-parity.md`.
- [ ] Full checks: typecheck, test, build, cargo fmt/clippy/test, react-doctor. Commit `feat(convert): defaults, detection and engine management`.
- [ ] Fresh reviewer on the whole branch; fix findings; report to Hency and wait for the word to merge and release.
