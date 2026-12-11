import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { Layout } from "@/tools/json-editor/store/layout";
import type { TabItem } from "@/ui/organisms/tab-strip/tab-strip";

/** Tab titles and dirty flags, selected so typing in a document does not re-render the strip. */
export function useTabItems(runtime: WorkspaceRuntime, layout: Layout): TabItem[] {
  const leftIds = layout.tabs.map((tab) => tab.left.documentId);
  const names = useStore(
    runtime.documentsStore,
    useShallow((state) => leftIds.map((id) => state.documents[id]?.name ?? "Untitled")),
  );
  const dirty = useStore(
    runtime.documentsStore,
    useShallow((state) => leftIds.map((id) => state.documents[id]?.dirty ?? false)),
  );
  return layout.tabs.map((tab, index) => ({
    id: tab.id,
    title: names[index] ?? "Untitled",
    dirty: dirty[index] ?? false,
  }));
}
