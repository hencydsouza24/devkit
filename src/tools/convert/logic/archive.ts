import { FORMATS } from "./formats";
import { extensionOf } from "./naming";
import { categoryOf, type EngineId } from "./routing";

export type ZipKind =
  | { kind: "single-engine"; engine: EngineId }
  | { kind: "sequence"; ext: string }
  | { kind: "dash"; manifest: string }
  | { kind: "mixed" };

export function safeEntries(entries: string[]): string[] {
  return entries.filter((entry) => {
    if (entry.startsWith("/") || entry.endsWith("/")) return false;
    const parts = entry.split("/");
    return !parts.some((part) => part.startsWith(".") || part === "__MACOSX");
  });
}

const engineOf = (ext: string) => {
  const readable = FORMATS.filter((f) => f.read && f.ext === ext && f.engine !== "vectorizer");
  return (readable.find((f) => f.engine === "magick") ?? readable[0])?.engine ?? null;
};

export function classifyZip(entries: string[]): ZipKind {
  const manifest = entries.find((entry) => extensionOf(entry) === "mpd");
  if (manifest) return { kind: "dash", manifest };
  const exts = entries.map(extensionOf);
  if (exts.length > 1 && exts.every((ext) => ext === exts[0]) && categoryOf(exts[0]) === "image") {
    return { kind: "sequence", ext: exts[0] };
  }
  const engines = new Set(exts.map(engineOf));
  const [only] = engines;
  return engines.size === 1 && only ? { kind: "single-engine", engine: only } : { kind: "mixed" };
}
