import { byteLength, checkSize, SIZE_LIMITS } from "@/lib/files/size";

export { byteLength, checkSize, SIZE_LIMITS };

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
