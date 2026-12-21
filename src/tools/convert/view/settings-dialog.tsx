import { Dialog } from "@base-ui/react/dialog";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import type { EngineId } from "../logic/routing";
import type { Settings } from "../logic/settings";
import { engineFor, type Item } from "../store/queue";

type NumberKey = "quality" | "width" | "height" | "depth" | "audioBitrate" | "sampleRate" | "channels" | "videoBitrate" | "fps";
type TextKey = "resolution" | "videoCodec" | "audioCodec";

type Field =
  | { kind: "number"; key: NumberKey; label: string; placeholder: string }
  | { kind: "text"; key: TextKey; label: string; placeholder: string }
  | { kind: "choice"; key: keyof Settings; label: string; options: readonly (readonly [string, Settings[keyof Settings]])[] };

const onOff = [["On", undefined], ["Off", false]] as const;

const IMAGE: Field[] = [
  { kind: "number", key: "width", label: "Width", placeholder: "e.g. 1920" },
  { kind: "number", key: "height", label: "Height", placeholder: "e.g. 1080" },
  { kind: "choice", key: "resizeMode", label: "Resize mode", options: [["Contain", undefined], ["Cover", "cover"], ["Stretch", "stretch"]] },
  { kind: "number", key: "quality", label: "Quality (%)", placeholder: "e.g. 85" },
  { kind: "number", key: "depth", label: "Colour depth (bits)", placeholder: "e.g. 8" },
  { kind: "choice", key: "colorSpace", label: "Colour space", options: [["Auto", undefined], ["sRGB", "srgb"], ["Gray", "gray"], ["CMYK", "cmyk"]] },
  { kind: "choice", key: "transparency", label: "Transparency", options: onOff },
  { kind: "choice", key: "singleSize", label: "Animation", options: [["Keep", undefined], ["First frame", true]] },
  { kind: "choice", key: "frames", label: "Individual frames", options: [["Off", undefined], ["One file per frame", true]] },
];
const VECTOR: Field[] = [
  { kind: "choice", key: "vectorize", label: "Detail", options: [["Poster", undefined], ["Black & white", "bw"], ["Photo", "photo"]] },
  { kind: "choice", key: "optimizeSvg", label: "Optimize SVG", options: onOff },
];
const AUDIO: Field[] = [
  { kind: "number", key: "audioBitrate", label: "Audio bitrate (kbps)", placeholder: "e.g. 192" },
  { kind: "number", key: "sampleRate", label: "Sample rate (Hz)", placeholder: "e.g. 48000" },
  { kind: "number", key: "channels", label: "Audio channels", placeholder: "e.g. 2" },
  { kind: "text", key: "audioCodec", label: "Audio codec", placeholder: "Auto" },
];
const VIDEO: Field[] = [
  { kind: "choice", key: "speed", label: "Speed", options: [["Slowest", "veryslow"], ["Slow", "slow"], ["Medium", undefined], ["Fast", "fast"], ["Fastest", "ultrafast"]] },
  { kind: "number", key: "fps", label: "Frame rate (FPS)", placeholder: "e.g. 30" },
  { kind: "text", key: "resolution", label: "Resolution", placeholder: "e.g. 1920x1080" },
  { kind: "number", key: "videoBitrate", label: "Video bitrate (kbps)", placeholder: "e.g. 4000" },
  { kind: "text", key: "videoCodec", label: "Video codec", placeholder: "Auto, or h264_videotoolbox" },
  ...AUDIO,
];
const ANIMATION: Field[] = [VIDEO[1], VIDEO[2]];
const METADATA: Field = { kind: "choice", key: "metadata", label: "Metadata", options: [["Keep", "keep"], ["Remove", "remove"]] };

function fieldsFor(item: Item, engine: EngineId | null): Field[] {
  const category = item.targets.find((t) => t.ext === item.target)?.category;
  if (engine === "vectorizer") return VECTOR;
  if (engine === "magick") return [...IMAGE, METADATA];
  if (engine === "ffmpeg") {
    if (category === "audio") return [...AUDIO, METADATA];
    if (category === "image") return [...ANIMATION, METADATA];
    return [...VIDEO, METADATA];
  }
  return [];
}

const ENGINE_LABELS: Record<EngineId, string> = {
  magick: "ImageMagick",
  ffmpeg: "ffmpeg",
  pandoc: "pandoc",
  vectorizer: "Vectorizer",
  svgpdf: "SVG to PDF",
  midi: "MIDI",
  soundfont: "SoundFont",
};

export interface SettingsDialogProps {
  item: Item;
  onApply(settings: Settings, engine: EngineId | null): void;
}

export function SettingsDialog({ item, onApply }: SettingsDialogProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(item.settings);
  const [engine, setEngine] = useState(engineFor(item));
  const engines = item.targets.find((t) => t.ext === item.target)?.engines ?? [];
  const fields = fieldsFor(item, engine);
  if (engines.length < 2 && fields.length === 0) return null;

  const set = (key: keyof Settings, value: Settings[keyof Settings]) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(item.settings);
          setEngine(engineFor(item));
        }
      }}
    >
      <Dialog.Trigger
        render={
          <Button size="sm" variant="ghost" aria-label={`Settings for ${item.name}`} disabled={item.status === "running" || item.status === "queued"}>
            <SlidersHorizontal aria-hidden size={14} />
          </Button>
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/40 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[28rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-control border border-rule bg-panel p-5 text-ink shadow-lg transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0">
          <Dialog.Title className="text-base font-bold">Conversion settings</Dialog.Title>
          <Dialog.Description className="truncate text-xs text-ink-muted">{item.name} to .{item.target}</Dialog.Description>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-1">
            {engines.length > 1 && engine ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">Converter</span>
                <span>
                  <SegmentedControl ariaLabel="Converter" value={engine} options={engines.map((id) => ({ value: id, label: ENGINE_LABELS[id] }))} onChange={(value) => setEngine(engines.find((id) => id === value) ?? null)} />
                </span>
              </div>
            ) : null}
            {fields.map((field) =>
              field.kind === "choice" ? (
                <div key={field.key} className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium">{field.label}</span>
                  <span>
                    <SegmentedControl
                      ariaLabel={field.label}
                      value={(field.options.find(([, v]) => v === draft[field.key]) ?? field.options[0])[0]}
                      options={field.options.map(([label]) => ({ value: label, label }))}
                      onChange={(label) => set(field.key, field.options.find(([l]) => l === label)?.[1])}
                    />
                  </span>
                </div>
              ) : (
                <label key={field.key} className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium">{field.label}</span>
                  <Input
                    type={field.kind === "number" ? "number" : "text"}
                    min={1}
                    placeholder={field.placeholder}
                    value={draft[field.key] ?? ""}
                    onValueChange={(value) => set(field.key, value === "" ? undefined : field.kind === "number" ? Math.max(1, Math.round(Number(value))) : value)}
                  />
                </label>
              ),
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Dialog.Close render={<Button size="sm" variant="ghost">Cancel</Button>} />
            <Button
              size="sm"
              onClick={() => {
                onApply(draft, engine);
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
