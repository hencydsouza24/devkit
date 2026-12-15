import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createSafeStorage } from "@/lib/storage/zustand-storage";

export const THEMES = ["system", "light", "dark"] as const;
export const ACCENTS = ["orange", "blue", "violet", "green", "pink"] as const;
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
      accent: "orange",
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
    }),
    { name: "devkit.theme", storage: createJSONStorage(createSafeStorage) },
  ),
);

function apply({ theme, accent }: ThemeState, animate: boolean) {
  const update = () => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = accent;
  };
  const crossfade =
    animate &&
    "startViewTransition" in document &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (crossfade) {
    const transition = document.startViewTransition(update);
    // A quick second change skips this one; its promises then reject, and the update still ran.
    for (const done of [transition.ready, transition.finished, transition.updateCallbackDone]) {
      done.catch(() => {});
    }
  } else update();
  // The native title bar, and what prefers-color-scheme reports, follow the window theme.
  if (isTauri()) void getCurrentWindow().setTheme(theme === "system" ? null : theme);
}

/** Applies the saved look now and on every change. */
export function syncTheme(): () => void {
  apply(useThemeStore.getState(), false);
  return useThemeStore.subscribe((state) => apply(state, true));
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
