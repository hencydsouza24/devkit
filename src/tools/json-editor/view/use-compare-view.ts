import { useStore } from "zustand";
import type { CompareView } from "@/tools/json-editor/compare-options";
import type { WorkspaceRuntime } from "@/tools/json-editor/runtime";
import type { TabLayout } from "@/tools/json-editor/store/layout";

export type TextDiffTab = TabLayout & { right: NonNullable<TabLayout["right"]> };

/** Which compare view is chosen, and the tab when the text view is the one showing. */
export function useCompareView(runtime: WorkspaceRuntime, tab: TabLayout | undefined) {
  const compareView = useStore(runtime.compareOptions, (state) => state.options.view);
  const textDiffTab: TextDiffTab | null =
    tab?.right && tab.compare && compareView === "text" ? { ...tab, right: tab.right } : null;
  return {
    compareView,
    setCompareView: (view: CompareView) => runtime.compareOptions.getState().update({ view }),
    textDiffTab,
  };
}
