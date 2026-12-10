export type DecodeResult =
  | { ok: true; text: string; hadBom: boolean }
  | { ok: false; reason: "not-utf8" };

const BOM = "\uFEFF";

export function decodeUtf8Strict(bytes: Uint8Array): DecodeResult {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let decoded: string;
  try {
    decoded = decoder.decode(bytes);
  } catch {
    return { ok: false, reason: "not-utf8" };
  }
  const hadBom = decoded.startsWith(BOM);
  return { ok: true, text: hadBom ? decoded.slice(1) : decoded, hadBom };
}
