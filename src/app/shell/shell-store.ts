import { create } from "zustand";

interface ShellState {
  activeId: string | null;
  setActiveId(id: string): void;
}

export const useShellStore = create<ShellState>()((set) => ({
  activeId: null,
  setActiveId: (activeId) => set({ activeId }),
}));
