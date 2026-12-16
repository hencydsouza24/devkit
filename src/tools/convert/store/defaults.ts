import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createSafeStorage } from "@/lib/storage/zustand-storage";
import type { Category } from "../logic/routing";
import type { Settings } from "../logic/settings";

type DefaultCategory = Exclude<Category, "archive">;

export interface ConvertDefaults {
  template: string;
  targets: Partial<Record<DefaultCategory, string>>;
  metadata: Settings["metadata"];
  imageQuality: number | null;
  audioBitrate: number | null;
  videoSpeed: NonNullable<Settings["speed"]>;
  detect: boolean;
  update(changes: Partial<Omit<ConvertDefaults, "update">>): void;
}

export const useConvertDefaults = create<ConvertDefaults>()(
  persist(
    (set) => ({
      template: "%name%",
      targets: {},
      metadata: "keep",
      imageQuality: null,
      audioBitrate: null,
      videoSpeed: "medium",
      detect: false,
      update: (changes) => set(changes),
    }),
    { name: "devkit.convert", storage: createJSONStorage(createSafeStorage) },
  ),
);

export function defaultSettings(defaults: ConvertDefaults, category: Category | null): Settings {
  const settings: Settings = { metadata: defaults.metadata };
  if (category === "image" && defaults.imageQuality) settings.quality = defaults.imageQuality;
  if ((category === "audio" || category === "video") && defaults.audioBitrate) settings.audioBitrate = defaults.audioBitrate;
  if (category === "video" && defaults.videoSpeed !== "medium") settings.speed = defaults.videoSpeed;
  return settings;
}
