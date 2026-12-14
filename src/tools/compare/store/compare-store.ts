import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { CompareRequest } from "@/lib/compare-handoff";
import type { CompareContent, CompareViewKind } from "@/lib/storage/compares";
import { createSafeStorage } from "@/lib/storage/zustand-storage";
import { moveItem } from "@/ui/organisms/tab-strip/move-item";
import type { TextDiffToolbarOptions } from "@/ui/organisms/merge-view/text-diff-toolbar";

export type DiffSide = "left" | "right";

export interface CompareTab extends CompareContent {
  /** In the saved list under this id. */
  saved: boolean;
  /** Changed since it was last saved; meaningless until saved. */
  dirty: boolean;
}

export const DEFAULT_DIFF_OPTIONS: TextDiffToolbarOptions = {
  layout: "split",
  precision: "word",
  ignoreWhitespace: false,
  ignoreCase: false,
  hideUnchanged: false,
  wrap: false,
};

const DEFAULT_LABELS = { left: "Original", right: "Modified" };
/** localStorage is small: past this, open tabs come back without their text. */
const MAX_PERSISTED_CHARS = 512 * 1024;

export function createTab(name: string, patch: Partial<CompareTab> = {}): CompareTab {
  return {
    id: crypto.randomUUID(),
    name,
    leftText: "",
    rightText: "",
    leftLabel: DEFAULT_LABELS.left,
    rightLabel: DEFAULT_LABELS.right,
    view: "text",
    saved: false,
    dirty: false,
    ...patch,
  };
}

/** True when closing the tab would lose something. */
export function hasUnsavedWork(tab: CompareTab): boolean {
  return tab.saved ? tab.dirty : tab.leftText !== "" || tab.rightText !== "";
}

function nextName(tabs: readonly CompareTab[]): string {
  const taken = new Set(tabs.map((tab) => tab.name));
  let n = 1;
  while (taken.has(`Compare ${n}`)) n += 1;
  return `Compare ${n}`;
}

export interface CompareState {
  /** Never empty. */
  tabs: CompareTab[];
  activeId: string;
  options: TextDiffToolbarOptions;
  select(id: string): void;
  newTab(): void;
  /** Shows a saved comparison, reusing its tab if it is already open. */
  openSaved(compare: CompareContent): void;
  openRequest(request: CompareRequest): void;
  close(id: string): void;
  rename(id: string, name: string): void;
  reorder(from: number, to: number): void;
  setSideText(side: DiffSide, text: string): void;
  setSideFile(side: DiffSide, label: string, text: string): void;
  renameSide(side: DiffSide, label: string): void;
  setView(view: CompareViewKind): void;
  swap(): void;
  clear(side?: DiffSide): void;
  /** `written` is what reached the list: edits made while saving keep the tab dirty. */
  markSaved(written: CompareContent): void;
  forgetSaved(id: string): void;
  updateOptions(patch: Partial<TextDiffToolbarOptions>): void;
}

export const useCompareStore = create<CompareState>()(
  persist(
    (set, get) => {
      const first = createTab("Compare 1");

      const editActive = (edit: (tab: CompareTab) => Partial<CompareTab>) =>
        set((state) => ({
          tabs: state.tabs.map((tab) =>
            tab.id === state.activeId ? { ...tab, ...edit(tab), dirty: true } : tab,
          ),
        }));

      /** An untouched tab is replaced rather than left behind. */
      const show = (tab: CompareTab) =>
        set((state) => {
          const active = state.tabs.find((open) => open.id === state.activeId);
          const reuse = active && !active.saved && !hasUnsavedWork(active);
          return {
            tabs: reuse
              ? state.tabs.map((open) => (open.id === active.id ? tab : open))
              : [...state.tabs, tab],
            activeId: tab.id,
          };
        });

      return {
        tabs: [first],
        activeId: first.id,
        options: DEFAULT_DIFF_OPTIONS,

        select: (activeId) => set({ activeId }),

        newTab() {
          set((state) => {
            const tab = createTab(nextName(state.tabs));
            return { tabs: [...state.tabs, tab], activeId: tab.id };
          });
        },

        openSaved(compare) {
          if (get().tabs.some((tab) => tab.id === compare.id)) set({ activeId: compare.id });
          else show({ ...compare, saved: true, dirty: false });
        },

        openRequest(request) {
          show(createTab(nextName(get().tabs), request));
        },

        close(id) {
          set((state) => {
            const index = state.tabs.findIndex((tab) => tab.id === id);
            if (index < 0) return state;
            const rest = state.tabs.filter((tab) => tab.id !== id);
            const tabs = rest.length > 0 ? rest : [createTab("Compare 1")];
            const activeId =
              state.activeId === id ? tabs[Math.min(index, tabs.length - 1)].id : state.activeId;
            return { tabs, activeId };
          });
        },

        rename(id, name) {
          const trimmed = name.trim();
          if (!trimmed) return;
          set((state) => ({
            tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, name: trimmed } : tab)),
          }));
        },

        reorder(from, to) {
          set((state) => ({ tabs: moveItem(state.tabs, from, to) }));
        },

        setSideText(side, text) {
          editActive(() => (side === "left" ? { leftText: text } : { rightText: text }));
        },

        setSideFile(side, label, text) {
          editActive(() =>
            side === "left"
              ? { leftLabel: label, leftText: text }
              : { rightLabel: label, rightText: text },
          );
        },

        renameSide(side, label) {
          const trimmed = label.trim();
          if (!trimmed) return;
          editActive(() => (side === "left" ? { leftLabel: trimmed } : { rightLabel: trimmed }));
        },

        setView(view) {
          editActive(() => ({ view }));
        },

        swap() {
          editActive((tab) => ({
            leftText: tab.rightText,
            rightText: tab.leftText,
            leftLabel: tab.rightLabel,
            rightLabel: tab.leftLabel,
          }));
        },

        clear(side) {
          editActive(() => ({
            ...(side !== "right" && { leftText: "", leftLabel: DEFAULT_LABELS.left }),
            ...(side !== "left" && { rightText: "", rightLabel: DEFAULT_LABELS.right }),
          }));
        },

        markSaved(written) {
          set((state) => ({
            tabs: state.tabs.map((tab) => {
              if (tab.id !== written.id) return tab;
              const dirty = (
                ["leftText", "rightText", "leftLabel", "rightLabel", "view"] as const
              ).some((key) => tab[key] !== written[key]);
              return { ...tab, saved: true, dirty };
            }),
          }));
        },

        forgetSaved(id) {
          set((state) => ({
            tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, saved: false } : tab)),
          }));
        },

        updateOptions(patch) {
          set((state) => ({ options: { ...state.options, ...patch } }));
        },
      };
    },
    {
      name: "devkit.diffChecker",
      version: 1,
      storage: createJSONStorage(createSafeStorage),
      // Version 0 held the single comparison of the old Diff Checker.
      migrate(persisted, version) {
        if (version > 0) return persisted as CompareState;
        const { options, ...old } = persisted as Partial<CompareTab> & {
          options?: TextDiffToolbarOptions;
        };
        const tab = createTab("Compare 1", old);
        return { tabs: [tab], activeId: tab.id, options: options ?? DEFAULT_DIFF_OPTIONS } as CompareState;
      },
      partialize: (state) => {
        let room = MAX_PERSISTED_CHARS;
        const tabs = state.tabs.flatMap((tab) => {
          const size = tab.leftText.length + tab.rightText.length;
          if (size <= room) {
            room -= size;
            return [tab];
          }
          // A saved tab stripped of its text could be saved over the good copy: leave it closed.
          return tab.saved ? [] : [{ ...tab, leftText: "", rightText: "" }];
        });
        return { tabs, activeId: state.activeId, options: state.options };
      },
      merge(persisted, current) {
        const stored = persisted as Partial<CompareState> | undefined;
        const tabs = stored?.tabs?.length ? stored.tabs : current.tabs;
        const activeId = tabs.some((tab) => tab.id === stored?.activeId) ? stored!.activeId! : tabs[0].id;
        return { ...current, ...stored, tabs, activeId };
      },
    },
  ),
);

export function selectActiveTab(state: CompareState): CompareTab {
  return state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0];
}
