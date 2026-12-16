import { extensionOf } from "./naming";
import { categoryOf } from "./routing";

/** How much of a file detection needs to see. */
export const DETECT_BYTES = 4100;

export async function detectExt(bytes: Uint8Array): Promise<string | null> {
  const { fileTypeFromBuffer } = await import("file-type");
  return (await fileTypeFromBuffer(bytes))?.ext ?? null;
}

/** Still images with unambiguous signatures: a wrong extension among these is safe to correct. */
const PLAIN_IMAGES = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp"]);

export function correctedName(name: string, detected: string | null): string {
  if (!detected) return name;
  const ext = extensionOf(name);
  const current = categoryOf(ext);
  const actual = categoryOf(detected);
  if (!actual || actual === "archive" || ext === detected) return name;
  const bothPlain = PLAIN_IMAGES.has(ext) && PLAIN_IMAGES.has(detected);
  const sameJpeg = ["jpg", "jpeg"].includes(ext) && ["jpg", "jpeg"].includes(detected);
  // Within a category the signature is often the container's (a .mov reads as mp4), so trust the name.
  if (sameJpeg || (current === actual && !bothPlain)) return name;
  if (current === "document" || current === "archive") return name;
  return `${ext ? name.slice(0, -(ext.length + 1)) : name}.${detected}`;
}
