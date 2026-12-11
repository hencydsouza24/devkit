import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createSafeStorage } from "@/lib/storage/zustand-storage";
import { MAX_MERGE_UNDO } from "@/lib/text-diff/text-diff-controller";
import type { TextDiffToolbarOptions } from "@/ui/organisms/text-diff-view/text-diff-toolbar";

export type DiffSide = "left" | "right";
export type DiffViewMode = "edit" | "diff";

export interface DiffMergeUndoEntry {
  side: DiffSide;
  previousText: string;
  writtenText: string;
}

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
  viewMode: DiffViewMode;
  options: TextDiffToolbarOptions;
  undoStack: DiffMergeUndoEntry[];
  setSideText(side: DiffSide, text: string): void;
  setSideFile(side: DiffSide, label: string, text: string): void;
  setViewMode(mode: DiffViewMode): void;
  updateOptions(patch: Partial<TextDiffToolbarOptions>): void;
  swap(): void;
  clear(side?: DiffSide): void;
  applyMerge(side: DiffSide, writtenText: string): void;
  undoMerge(): { ok: true; side: DiffSide } | { ok: false; message: string };
}

export const useDiffCheckerStore = create<DiffCheckerState>()(
  persist(
    (set, get) => ({
      leftText: "",
      rightText: "",
      leftLabel: "Original",
      rightLabel: "Modified",
      viewMode: "edit",
      options: DEFAULT_DIFF_OPTIONS,
      undoStack: [],

      setSideText(side, text) {
        set(side === "left" ? { leftText: text } : { rightText: text });
      },

      setSideFile(side, label, text) {
        set(
          side === "left"
            ? { leftLabel: label, leftText: text, undoStack: [] }
            : { rightLabel: label, rightText: text, undoStack: [] },
        );
      },

      setViewMode(viewMode) {
        set({ viewMode });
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
          undoStack: [],
        }));
      },

      clear(side) {
        if (side === "left") {
          set({ leftText: "", leftLabel: "Original", undoStack: [] });
          return;
        }
        if (side === "right") {
          set({ rightText: "", rightLabel: "Modified", undoStack: [] });
          return;
        }
        set({
          leftText: "",
          rightText: "",
          leftLabel: "Original",
          rightLabel: "Modified",
          viewMode: "edit",
          undoStack: [],
        });
      },

      applyMerge(side, writtenText) {
        const current = get();
        const previousText = side === "left" ? current.leftText : current.rightText;
        const entry: DiffMergeUndoEntry = { side, previousText, writtenText };
        set({
          ...(side === "left" ? { leftText: writtenText } : { rightText: writtenText }),
          undoStack: [entry, ...current.undoStack].slice(0, MAX_MERGE_UNDO),
        });
      },

      undoMerge() {
        const current = get();
        const [latest, ...rest] = current.undoStack;
        if (!latest) return { ok: false, message: "Nothing to undo" };
        const activeText = latest.side === "left" ? current.leftText : current.rightText;
        if (activeText !== latest.writtenText) {
          return {
            ok: false,
            message: "Cannot undo: that side was edited after the merge",
          };
        }
        set({
          ...(latest.side === "left"
            ? { leftText: latest.previousText }
            : { rightText: latest.previousText }),
          undoStack: rest,
        });
        return { ok: true, side: latest.side };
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
          viewMode: persistTexts ? state.viewMode : "edit",
          options: state.options,
        };
      },
    },
  ),
);
