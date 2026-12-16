import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, AudioLines, FileQuestion, FileText, FileVideo, Image as ImageIcon, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { Button } from "@/ui/atoms/button/button";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";
import { FormatPicker, type FormatGroup } from "@/ui/molecules/format-picker/format-picker";
import { Notice } from "@/ui/molecules/notice/notice";
import type { Output } from "../engines/engine";
import type { Category, Target } from "../logic/routing";
import { DOWNLOAD_FOR, type ConvertServices, type DownloadId } from "../services";
import { extensionOf } from "../logic/naming";
import { engineFor, type Item, type Queue } from "../store/queue";

const CATEGORY = {
  image: { label: "Image", Icon: ImageIcon },
  audio: { label: "Audio", Icon: AudioLines },
  video: { label: "Video", Icon: FileVideo },
  document: { label: "Document", Icon: FileText },
  archive: { label: "Archive", Icon: Archive },
} satisfies Record<Category, { label: string; Icon: typeof Archive }>;

const DOWNLOADS: Record<DownloadId, string> = {
  ffmpeg: "ffmpeg for audio and video (about 55 MB)",
  pandoc: "pandoc for documents (about 45 MB)",
  magick: "ImageMagick for images (about 15 MB)",
};

function groupsFor(targets: Target[]): FormatGroup[] {
  const groups = new Map<Category, Set<string>>();
  for (const target of targets) {
    const set = groups.get(target.category) ?? new Set();
    groups.set(target.category, set.add(target.ext));
  }
  return [...groups].map(([category, exts]) => ({ label: CATEGORY[category].label, options: [...exts] }));
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function intake(queue: Queue, services: ConvertServices, paths: string[]) {
  const zips = paths.filter((path) => extensionOf(path) === "zip");
  const files = paths.filter((path) => !zips.includes(path));
  const failures: string[] = [];
  const failed = (path: string, reason: unknown) => failures.push(`${path.slice(path.lastIndexOf("/") + 1)}: ${message(reason)}`);
  const names = new Map<string, string>();
  await Promise.all(files.map((path) => services.nameFor(path).then((name) => names.set(path, name), (reason: unknown) => failed(path, reason))));
  const readable = files.filter((path) => names.has(path));
  queue.getState().add(readable, (path) => names.get(path) ?? path);
  for (const zip of zips) {
    try {
      queue.getState().addArchive(zip, await services.openZip(zip));
    } catch (reason) {
      failed(zip, reason);
    }
  }
  if (failures.length > 0) throw new Error(failures.join("\n"));
}

export interface ConvertWorkspaceProps {
  queue: Queue;
  services: ConvertServices;
  /** Extra controls for one row, such as its settings button. */
  rowActions?(item: Item): ReactNode;
}

export function ConvertWorkspace({ queue, services, rowActions }: ConvertWorkspaceProps) {
  const items = useStore(queue, (state) => state.items);
  const actions = queue.getState();
  const [error, setError] = useState<string | null>(null);
  const client = useQueryClient();
  const status = useQuery({ queryKey: ["convert", "engines"], queryFn: () => services.engineStatus() });
  const install = useMutation({
    mutationFn: (ids: DownloadId[]) => Promise.all(ids.map((id) => services.installEngine(id))),
    onSettled: () => client.invalidateQueries({ queryKey: ["convert", "engines"] }),
  });

  useEffect(
    () => services.onDrop((paths) => void intake(queue, services, paths).catch((reason: unknown) => setError(message(reason)))),
    [queue, services],
  );

  const installed = new Set(status.data?.filter((e) => e.installed).map((e) => e.id));
  const missing = status.data
    ? [...new Set(items.flatMap((item) => {
        const engine = engineFor(item);
        const need = engine ? DOWNLOAD_FOR[engine] : undefined;
        return need && !installed.has(need) ? [need] : [];
      }))]
    : [];
  const busy = items.some((item) => item.status === "running" || item.status === "queued");
  const finished = items.flatMap((item) => (item.status === "done" ? item.outputs : []));

  const attempt = (work: Promise<unknown>) => {
    setError(null);
    work.catch((reason: unknown) => setError(message(reason)));
  };
  const pick = () => attempt(services.pickFiles().then((paths) => intake(queue, services, paths)));
  const save = (outputs: Output[]) =>
    attempt(outputs.length === 1 ? services.saveOne(outputs[0], items.map((item) => item.path)) : services.saveToFolder(outputs));

  if (items.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 p-7">
        <button
          type="button"
          onClick={pick}
          className="flex flex-1 flex-col items-center justify-center gap-3 rounded-control border border-dashed border-rule text-ink-muted transition-colors duration-100 hover:border-accent hover:text-ink"
        >
          <span className="text-lg font-bold text-ink">Drop files here or click to choose</span>
          <span className="text-sm">Images, audio, video, documents. Everything is converted on this Mac.</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-7 py-3">
        <Button size="sm" variant="secondary" onClick={pick}>Add files</Button>
        <FormatPicker
          ariaLabel="Set all to"
          placeholder="Set all to"
          value={null}
          disabled={busy}
          groups={groupsFor(items.flatMap((item) => item.targets))}
          onChange={actions.setAllTargets}
        />
        {busy ? (
          <Button size="sm" variant="secondary" onClick={actions.stopAll}>Stop all</Button>
        ) : (
          <Button size="sm" disabled={missing.length > 0 || items.every((i) => i.status === "done")} onClick={() => void actions.convertAll()}>
            Convert all
          </Button>
        )}
        {finished.length > 0 ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => attempt(services.saveToFolder(finished))}>Save all</Button>
            <Button size="sm" variant="secondary" onClick={() => attempt(services.saveZip(finished, items.map((item) => item.path)))}>Save as ZIP</Button>
          </>
        ) : null}
        <span className="ml-auto flex gap-1">
          {items.some((i) => i.status === "done") ? (
            <Button size="sm" variant="ghost" onClick={() => actions.clear("done")}>Clear completed</Button>
          ) : null}
          {items.some((i) => i.status === "failed") ? (
            <Button size="sm" variant="ghost" onClick={() => actions.clear("failed")}>Clear failed</Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => actions.clear("all")}>Clear all</Button>
        </span>
      </div>

      {missing.length > 0 ? (
        <Notice
          status={install.isPending ? "pending" : install.isError ? "error" : "pending"}
          message={
            install.isPending
              ? "Downloading converters…"
              : install.isError
                ? `Download failed: ${message(install.error)}`
                : `One-time download needed: ${missing.map((id) => DOWNLOADS[id]).join(", ")}`
          }
          actions={
            install.isPending ? null : (
              <Button size="sm" variant="secondary" onClick={() => install.mutate(missing)}>
                {install.isError ? "Try again" : "Download"}
              </Button>
            )
          }
        />
      ) : null}
      {error ? <Notice status="error" message={error} onDismiss={() => setError(null)} /> : null}

      <ul className="min-h-0 flex-1 overflow-y-auto">
        {items.map((item) => {
          const { Icon, label } = item.category ? CATEGORY[item.category] : { Icon: FileQuestion, label: "Unknown file" };
          const active = item.status === "running" || item.status === "queued";
          return (
            <li key={item.id} className="border-b border-rule px-7 py-3">
              <div className="flex items-center gap-3">
                <Icon size={18} className="shrink-0 text-ink-muted" role="img" aria-label={label} />
                <span className="min-w-0 flex-1 truncate text-sm" title={item.name}>{item.name}</span>
                {item.status === "running" ? (
                  <StatusBadge status="pending" label={item.progress === null ? "Converting" : `${Math.round(item.progress * 100)}%`} />
                ) : item.status === "queued" ? (
                  <StatusBadge status="pending" label="Waiting" />
                ) : item.status === "done" ? (
                  <StatusBadge status="valid" label="Done" />
                ) : item.status === "failed" ? (
                  <StatusBadge status="error" label="Failed" />
                ) : null}
                {item.targets.length > 0 ? (
                  <FormatPicker
                    ariaLabel={`Convert ${item.name} to`}
                    value={item.target}
                    disabled={active}
                    groups={groupsFor(item.targets)}
                    onChange={(target) => actions.setTarget(item.id, target)}
                  />
                ) : (
                  <span className="text-xs text-ink-muted">Can’t convert this file type</span>
                )}
                {item.status === "failed"
                  ? item.targets
                      .find((t) => t.ext === item.target)
                      ?.engines.filter((engine) => engine !== engineFor(item))
                      .map((engine) => (
                        <Button
                          key={engine}
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            actions.setEngine(item.id, engine);
                            void actions.convert(item.id);
                          }}
                        >
                          Try with {engine === "magick" ? "ImageMagick" : engine}
                        </Button>
                      ))
                  : null}
                {rowActions?.(item)}
                {item.status === "done" ? (
                  <Button size="sm" onClick={() => save(item.outputs)}>Save</Button>
                ) : (
                  <Button size="sm" variant="secondary" disabled={active || !item.target || missing.length > 0} onClick={() => void actions.convert(item.id)}>
                    Convert
                  </Button>
                )}
                <Button size="sm" variant="ghost" aria-label={`Remove ${item.name}`} onClick={() => actions.remove(item.id)}>
                  <X aria-hidden size={14} />
                </Button>
              </div>
              {item.error ? (
                <details className="mt-2 text-xs">
                  <summary className="cursor-default text-error">{item.error.trim().split("\n").at(-1)}</summary>
                  <pre className="mt-2 max-h-40 select-text overflow-auto rounded-control bg-panel p-3 font-mono text-ink-muted">{item.error}</pre>
                  <Button size="sm" variant="ghost" className="mt-1" onClick={() => attempt(navigator.clipboard.writeText(item.error ?? ""))}>
                    Copy log
                  </Button>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
