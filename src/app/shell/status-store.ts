import { create } from "zustand";
import type { Status } from "@/ui/atoms/status-badge/status-badge";

export interface StatusItem {
  id: string;
  label: string;
  status?: Status;
}

interface StatusState {
  items: StatusItem[];
  setItems(items: StatusItem[]): void;
}

export const useStatusStore = create<StatusState>()((set) => ({
  items: [],
  setItems: (items) => set({ items }),
}));
