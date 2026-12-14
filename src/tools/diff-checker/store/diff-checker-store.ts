import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createSafeStorage } from "@/lib/storage/zustand-storage";
import type { TextDiffToolbarOptions } from "@/ui/organisms/merge-view/text-diff-toolbar";

export type DiffSide = "left" | "right";

export const DEFAULT_DIFF_OPTIONS: TextDiffToolbarOptions = {
  layout: "split",
  precision: "word",
  ignoreWhitespace: false,
  ignoreCase: false,
  hideUnchanged: false,
  wrap: false,
};

export interface DiffCheckerState {
  leftText: string;
  rightText: string;
  leftLabel: string;
  rightLabel: string;
  options: TextDiffToolbarOptions;
  setSideText(side: DiffSide, text: string): void;
  setSideFile(side: DiffSide, label: string, text: string): void;
  updateOptions(patch: Partial<TextDiffToolbarOptions>): void;
  swap(): void;
  clear(side?: DiffSide): void;
}

export const useDiffCheckerStore = create<DiffCheckerState>()(
  persist(
    (set) => ({
      leftText: "",
      rightText: "",
      leftLabel: "Original",
      rightLabel: "Modified",
      options: DEFAULT_DIFF_OPTIONS,

      setSideText(side, text) {
        set(side === "left" ? { leftText: text } : { rightText: text });
      },

      setSideFile(side, label, text) {
        set(
          side === "left"
            ? { leftLabel: label, leftText: text }
            : { rightLabel: label, rightText: text },
        );
      },

      updateOptions(patch) {
        set((state) => ({ options: { ...state.options, ...patch } }));
      },

      swap() {
        set((state) => ({
          leftText: state.rightText,
          rightText: state.leftText,
          leftLabel: state.rightLabel,
          rightLabel: state.leftLabel,
        }));
      },

      clear(side) {
        if (side === "left") {
          set({ leftText: "", leftLabel: "Original" });
          return;
        }
        if (side === "right") {
          set({ rightText: "", rightLabel: "Modified" });
          return;
        }
        set({
          leftText: "",
          rightText: "",
          leftLabel: "Original",
          rightLabel: "Modified",
        });
      },

    }),
    {
      name: "devkit.diffChecker",
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => {
        const persistTexts = state.leftText.length + state.rightText.length <= 512 * 1024;
        return {
          leftText: persistTexts ? state.leftText : "",
          rightText: persistTexts ? state.rightText : "",
          leftLabel: persistTexts ? state.leftLabel : "Original",
          rightLabel: persistTexts ? state.rightLabel : "Modified",
          options: state.options,
        };
      },
    },
  ),
);
