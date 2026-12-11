import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createSafeStorage } from "@/lib/storage/zustand-storage";

interface ShellState {
  activeId: string | null;
  railCollapsed: boolean;
  setActiveId(id: string): void;
  setRailCollapsed(collapsed: boolean): void;
  toggleRail(): void;
}

export const useShellStore = create<ShellState>()(
  persist(
    (set) => ({
      activeId: null,
      railCollapsed: false,
      setActiveId: (activeId) => set({ activeId }),
      setRailCollapsed: (railCollapsed) => set({ railCollapsed }),
      toggleRail: () => set((state) => ({ railCollapsed: !state.railCollapsed })),
    }),
    {
      name: "devkit.shell",
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => ({ railCollapsed: state.railCollapsed }),
    },
  ),
);
