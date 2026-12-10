import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, use, useState } from "react";
import { useStore } from "zustand";
import { StatusStrip } from "@/app/shell/status-strip";
import { useStatusStore } from "@/app/shell/status-store";
import type { JsonEditorProps } from "@/tools/json-editor/editor/json-editor";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { createStoryRuntime, type HarnessProps } from "./workspace-story-support";
import { Workspace } from "./workspace";

/** A textarea with the engine's props, so these stories never load the real engine. */
export function FakeEditor({ text, mode, ariaLabel, readOnly, onTextChange }: JsonEditorProps) {
  const large = text.length > 100_000;
  return (
    <textarea
      aria-label={ariaLabel}
      data-mode={mode}
      readOnly={readOnly || large}
      value={large ? `(${text.length} characters)` : text}
      onChange={(event) => onTextChange(event.target.value)}
      className="h-full w-full resize-none bg-panel p-3 font-mono text-sm text-ink"
    />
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
