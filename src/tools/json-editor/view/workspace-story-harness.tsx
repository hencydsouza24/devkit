import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, use, useImperativeHandle, useState } from "react";
import { useStore } from "zustand";
import { StatusStrip } from "@/app/shell/status-strip";
import { useStatusStore } from "@/app/shell/status-store";
import type { JsonEditorProps } from "@/tools/json-editor/editor/json-editor";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { createStoryRuntime, type HarnessProps } from "./workspace-story-support";
import { Workspace } from "./workspace";

type Decorations = { key: number | string | undefined; classes: Record<string, string> };

function leafPaths(value: unknown, path: string[] = []): string[][] {
  if (typeof value !== "object" || value === null) return [path];
  const entries = Object.entries(value);
  return [path, ...entries.flatMap(([key, child]) => leafPaths(child, [...path, key]))];
}

function collect(text: string, decorate: JsonEditorProps["decorate"]): Record<string, string> {
  const classes: Record<string, string> = {};
  if (!decorate || text.length > 100_000) return classes;
  try {
    for (const path of leafPaths(JSON.parse(text))) {
      const name = decorate(path);
      if (name) classes[path.join("/") || "(root)"] = name;
    }
  } catch {
    // Not JSON: the real engine shows no tree either.
  }
  return classes;
}

/**
 * A textarea with the engine's props, so these stories never load the real engine. Like the
 * engine it decorates only in tree mode and only re-reads `decorate` when `decorationKey`
 * changes; the decorated paths are listed under the textarea.
 */
export function FakeEditor({
  text,
  mode,
  ariaLabel,
  readOnly,
  onTextChange,
  decorate,
  decorationKey,
  ref,
}: JsonEditorProps) {
  const large = text.length > 100_000;
  const [decorations, setDecorations] = useState<Decorations>(() => ({
    key: decorationKey,
    classes: collect(text, decorate),
  }));
  if (decorations.key !== decorationKey) {
    setDecorations({ key: decorationKey, classes: collect(text, decorate) });
  }
  const [scrolledTo, setScrolledTo] = useState<string | null>(null);
  useImperativeHandle(ref, () => ({
    expand: async () => {},
    scrollTo: async (path) => setScrolledTo(path.join("/") || "(root)"),
    focus: () => {},
  }));
  const shown = mode === "tree" ? Object.entries(decorations.classes) : [];
  return (
    <div className="flex h-full flex-col">
      <textarea
        aria-label={ariaLabel}
        data-mode={mode}
        readOnly={readOnly || large}
        value={large ? `(${text.length} characters)` : text}
        onChange={(event) => onTextChange(event.target.value)}
        className="min-h-0 w-full flex-1 resize-none bg-panel p-3 font-mono text-sm text-ink"
      />
      <ul aria-label={`${ariaLabel} highlights`} className="font-mono text-xs text-ink">
        {shown.map(([path, name]) => (
          <li key={path} className={name}>
            {name}: {path}
          </li>
        ))}
      </ul>
      {scrolledTo ? <p className="text-xs text-ink-muted">Scrolled to {scrolledTo}</p> : null}
    </div>
  );
}

function Loaded({ loading }: { loading: Promise<WorkspaceRuntime> }) {
  const runtime = use(loading);
  const items = useStore(useStatusStore, (state) => state.items);
  return (
    <>
      <Workspace runtime={runtime} editor={FakeEditor} />
      <StatusStrip items={items} />
    </>
  );
}

export function Harness(props: HarnessProps) {
  const [loading] = useState(() => createStoryRuntime(props));
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={<p>Loading</p>}>
        <Loaded loading={loading} />
      </Suspense>
    </QueryClientProvider>
  );
}
