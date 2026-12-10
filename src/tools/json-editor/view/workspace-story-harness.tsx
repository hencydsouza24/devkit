import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, use, useState } from "react";
import { useStore } from "zustand";
import { StatusStrip } from "@/app/shell/status-strip";
import { useStatusStore } from "@/app/shell/status-store";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { createStoryRuntime, type HarnessProps } from "./workspace-story-support";
import { FakeEditor } from "./fake-editor";
import { Workspace } from "./workspace";

function Loaded({ loading, compareDelayMs }: { loading: Promise<WorkspaceRuntime>; compareDelayMs?: number }) {
  const runtime = use(loading);
  const items = useStore(useStatusStore, (state) => state.items);
  return (
    <>
      <Workspace runtime={runtime} editor={FakeEditor} compareDelayMs={compareDelayMs} />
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
        <Loaded loading={loading} compareDelayMs={props.compareDelayMs} />
      </Suspense>
    </QueryClientProvider>
  );
}
