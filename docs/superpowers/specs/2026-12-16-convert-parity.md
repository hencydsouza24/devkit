# Convert: parity with VERT

Compared against VERT's `src/lib/converters/**` on 2026-12-16. Format lists live in `src/tools/convert/logic/formats.ts`.

## Same as VERT

- ImageMagick format list and directions, RAW read, raster to SVG, animated images.
- ffmpeg audio and video format lists, audio to video, video to audio and animation.
- pandoc format list and directions.
- Zip handling (one engine, image sequence, mixed), per-file settings, batch queue, file name template, default formats, metadata, file type detection.

## Different

| Item | VERT | devkit | Why |
|---|---|---|---|
| `.qoa` output | yes | read only | ffmpeg has no QOA encoder; VERT uses a JS package. |
| `.rmi` output | when a sound bank is embedded | read only | Needs a sound bank to embed. |
| `.sf3`, `.sfogg` output | yes | read only | Needs a Vorbis encoder for spessasynth. |
| `.jxl` via ffmpeg | yes | ImageMagick only | The pinned ffmpeg has no JXL encoder. |
| DASH zip | vertd server only | local ffmpeg (`.mpd` input) | No server in devkit. |
| Images linked from a document | resolved inside the wasm sandbox | not embedded | pandoc runs with `--sandbox`. |
| libvips, mediabunny | extra engines | not used | They are speed paths in the browser. |
| vertd, analytics, i18n, about/donate, debug page | yes | no | Out of scope in the spec. |

## How far each engine is verified

- ffmpeg: every output format converted with the pinned 8.1.2 binary from a generated sample (`ffmpeg-args.live.test.ts`). Input formats other than mp4 and wav are not individually tried.
- pandoc: every output format converted from markdown with the pinned 3.14 binary (`pandoc-args.live.test.ts`). Other inputs not individually tried.
- ImageMagick: see the end-to-end run; most of its ~150 formats are not individually tried.
- MIDI, soundfonts: round-trips on generated files in unit tests.
- SVG tracing: Rust tests on a generated PNG.
