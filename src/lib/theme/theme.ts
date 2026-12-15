import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createSafeStorage } from "@/lib/storage/zustand-storage";

export const THEMES = ["system", "light", "dark"] as const;
export const ACCENTS = ["blue", "violet", "green", "pink"] as const;
export type Theme = (typeof THEMES)[number];
export type Accent = (typeof ACCENTS)[number];

interface ThemeState {
  theme: Theme;
  accent: Accent;
  setTheme(theme: Theme): void;
  setAccent(accent: Accent): void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: "dark",
      accent: "blue",
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
    }),
    { name: "devkit.theme", storage: createJSONStorage(createSafeStorage) },
  ),
);

function apply({ theme, accent }: ThemeState) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.accent = accent;
  // The native title bar, and what prefers-color-scheme reports, follow the window theme.
  if (isTauri()) void getCurrentWindow().setTheme(theme === "system" ? null : theme);
}

/** Applies the saved look now and on every change. */
export function syncTheme(): () => void {
  apply(useThemeStore.getState());
  return useThemeStore.subscribe(apply);
}

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

function subscribeToSystem(onChange: () => void) {
  const query = darkQuery();
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** For engines that need to be told which of the two they are drawing. */
export function useIsDark(): boolean {
  const theme = useThemeStore((state) => state.theme);
  const systemDark = useSyncExternalStore(subscribeToSystem, () => darkQuery().matches);
  return theme === "system" ? systemDark : theme === "dark";
}
