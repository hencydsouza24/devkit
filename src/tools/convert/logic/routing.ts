import { FORMATS, type Format } from "./formats";

export type Category = "image" | "audio" | "video" | "document" | "archive";
export type EngineId = "magick" | "ffmpeg" | "pandoc" | "vectorizer" | "svgpdf" | "midi" | "soundfont";

export interface Target {
  ext: string;
  category: Category;
  /** Engines that can do this conversion, best first. */
  engines: EngineId[];
}

const ANIMATED = new Set(["gif", "webp", "apng", "avif", "jxl"]);
const ORDER: readonly EngineId[] = ["vectorizer", "svgpdf", "magick", "ffmpeg", "pandoc", "midi", "soundfont"];

export function categoryOf(ext: string): Category | null {
  const name = ext.toLowerCase();
  if (name === "zip") return "archive";
  const matches = FORMATS.filter((format) => format.ext === name);
  if (matches.length === 0) return null;
  return matches.some((format) => format.category === "image") ? "image" : matches[0].category;
}

function canPair(from: Format, to: Format): boolean {
  if (from.engine !== to.engine) return false;
  // ffmpeg turns stills into nothing useful: an image only goes through it if it can animate.
  if (from.engine === "ffmpeg" && from.category === "audio") return to.category !== "image";
  return true;
}

export function targetsFor(ext: string): Target[] {
  const name = ext.toLowerCase();
  const sources = FORMATS.filter(
    (format) => format.read && (format.ext === name || (name === "apng" && format.engine === "magick" && format.ext === "apng")),
  );
  const targets = new Map<string, Target>();
  for (const from of sources) {
    for (const to of FORMATS) {
      if (!to.write || to.ext === name || !canPair(from, to)) continue;
      if (from.engine === "ffmpeg" && to.category === "image" && !ANIMATED.has(to.ext)) continue;
      const target = targets.get(to.ext) ?? { ext: to.ext, category: to.category, engines: [] };
      if (!target.engines.includes(to.engine)) target.engines.push(to.engine);
      target.engines.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      targets.set(to.ext, target);
    }
  }
  return [...targets.values()];
}
