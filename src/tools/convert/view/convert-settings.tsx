import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import { FormatPicker } from "@/ui/molecules/format-picker/format-picker";
import { LabeledSwitch } from "@/ui/molecules/labeled-switch/labeled-switch";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import { FORMATS } from "../logic/formats";
import { nativeServices, type ConvertServices, type DownloadId } from "../services";
import { useConvertDefaults } from "../store/defaults";

const CATEGORIES = [
  ["image", "Images"],
  ["audio", "Audio"],
  ["video", "Videos"],
  ["document", "Documents"],
] as const;

const ENGINES: Record<DownloadId, string> = { ffmpeg: "ffmpeg", pandoc: "pandoc", magick: "ImageMagick" };

const SPEEDS = [
  { value: "slow", label: "Quality" },
  { value: "medium", label: "Balanced" },
  { value: "fast", label: "Fast" },
] as const;

const positive = (value: string) => (Number(value) > 0 ? Math.round(Number(value)) : null);
const row = "flex items-center justify-between gap-4";

export function ConvertSettings({ services = nativeServices }: { services?: ConvertServices }) {
  const defaults = useConvertDefaults();
  const client = useQueryClient();
  const status = useQuery({ queryKey: ["convert", "engines"], queryFn: () => services.engineStatus() });
  const change = useMutation({
    mutationFn: ({ id, installed }: { id: DownloadId; installed: boolean }) =>
      installed ? services.removeEngine(id) : services.installEngine(id),
    onSettled: () => client.invalidateQueries({ queryKey: ["convert", "engines"] }),
  });

  return (
    <section aria-labelledby="settings-convert" className="flex flex-col gap-4 border-t border-rule pt-7">
      <h2 id="settings-convert" className="text-lg font-bold">Convert</h2>
      <label className="flex flex-col gap-1.5">
        <span>File name</span>
        <Input value={defaults.template} onValueChange={(template) => defaults.update({ template })} />
        <span className="text-xs text-ink-muted">%name% %extension% %date% %time% %datetime% %unix%</span>
      </label>
      {CATEGORIES.map(([category, label]) => (
        <div key={category} className={row}>
          <span>{label} start as</span>
          <FormatPicker
            ariaLabel={`Default format for ${label.toLowerCase()}`}
            placeholder="Automatic"
            value={defaults.targets[category] ?? null}
            groups={[{ label, options: [...new Set(FORMATS.filter((f) => f.write && f.category === category).map((f) => f.ext))] }]}
            onChange={(ext) => defaults.update({ targets: { ...defaults.targets, [category]: ext } })}
          />
        </div>
      ))}
      {Object.keys(defaults.targets).length > 0 ? (
        <span>
          <Button size="sm" variant="ghost" onClick={() => defaults.update({ targets: {} })}>Reset formats to automatic</Button>
        </span>
      ) : null}
      <div className={row}>
        <span>Metadata</span>
        <SegmentedControl ariaLabel="Metadata" value={defaults.metadata} options={[{ value: "keep", label: "Keep" }, { value: "remove", label: "Remove" }]} onChange={(metadata) => defaults.update({ metadata })} />
      </div>
      <label className={row}>
        <span>Image quality (%)</span>
        <Input className="!w-28" type="number" min={1} max={100} placeholder="Auto" value={defaults.imageQuality ?? ""} onValueChange={(value) => defaults.update({ imageQuality: positive(value) })} />
      </label>
      <label className={row}>
        <span>Audio bitrate (kbps)</span>
        <Input className="!w-28" type="number" min={1} placeholder="Auto" value={defaults.audioBitrate ?? ""} onValueChange={(value) => defaults.update({ audioBitrate: positive(value) })} />
      </label>
      <div className={row}>
        <span>Video encoding</span>
        <SegmentedControl ariaLabel="Video encoding" value={SPEEDS.find((s) => s.value === defaults.videoSpeed)?.value ?? "medium"} options={[...SPEEDS]} onChange={(videoSpeed) => defaults.update({ videoSpeed })} />
      </div>
      <div className={row}>
        <span>Detect the real format of misnamed files</span>
        <LabeledSwitch label="" ariaLabel="Detect file type from contents" checked={defaults.detect} onChange={(detect) => defaults.update({ detect })} />
      </div>
      <h3 className="pt-2 text-sm font-bold">Converters</h3>
      {status.data?.map((engine) => (
        <div key={engine.id} className={row}>
          <span>
            {ENGINES[engine.id]}
            <span className="ml-2 text-xs text-ink-muted">
              {engine.installed ? `${Math.round(engine.sizeBytes / 1048576)} MB` : "Not downloaded"}
            </span>
          </span>
          <Button size="sm" variant="secondary" disabled={change.isPending} aria-label={`${engine.installed ? "Delete" : "Download"} ${ENGINES[engine.id]}`} onClick={() => change.mutate({ id: engine.id, installed: engine.installed })}>
            {change.isPending && change.variables.id === engine.id ? "Working…" : engine.installed ? "Delete" : "Download"}
          </Button>
        </div>
      ))}
      {change.isError ? <p role="alert" className="text-xs text-error">{String(change.error)}</p> : null}
    </section>
  );
}
