import { open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { readFile, stat, writeFile } from "@tauri-apps/plugin-fs";
import { SIZE_LIMITS, sha256Hex } from "@/tools/json-editor/logic/content";
import { decodeUtf8Strict } from "@/lib/files/decode";

export type FileErrorReason = "not-utf8" | "too-large" | "unreadable";

export class FileError extends Error {
  readonly reason: FileErrorReason;
  readonly cause?: unknown;

  constructor(reason: FileErrorReason, cause?: unknown) {
    super(reason);
    this.name = "FileError";
    this.reason = reason;
    this.cause = cause;
  }
}

export interface LoadedFile {
  path: string;
  text: string;
  hash: string;
  hadBom: boolean;
}

const JSON_FILTERS = [
  { name: "JSON", extensions: ["json", "jsonl", "ndjson"] },
  { name: "All files", extensions: ["*"] },
];

export function pickFileToOpen(): Promise<string | null> {
  return open({ multiple: false, directory: false, filters: JSON_FILTERS });
}

export function pickFileToSave(suggestedName: string): Promise<string | null> {
  const defaultPath = /\.[^./\\]+$/.test(suggestedName)
    ? suggestedName
    : `${suggestedName}.json`;
  return save({ defaultPath, filters: JSON_FILTERS });
}

export async function loadFile(path: string): Promise<LoadedFile> {
  let bytes: Uint8Array;
  try {
    const { size } = await stat(path);
    if (size > SIZE_LIMITS.openFileBytes) throw new FileError("too-large");
    bytes = await readFile(path);
  } catch (error) {
    if (error instanceof FileError) throw error;
    throw new FileError("unreadable", error);
  }
  const decoded = decodeUtf8Strict(bytes);
  if (!decoded.ok) throw new FileError(decoded.reason);
  return {
    path,
    text: decoded.text,
    hash: await sha256Hex(decoded.text),
    hadBom: decoded.hadBom,
  };
}

export async function saveFile(path: string, text: string): Promise<string> {
  await writeFile(path, new TextEncoder().encode(text));
  return sha256Hex(text);
}

export async function fileHash(path: string): Promise<string | null> {
  let size: number;
  try {
    ({ size } = await stat(path));
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  if (size > SIZE_LIMITS.openFileBytes) throw new FileError("too-large");
  const decoded = decodeUtf8Strict(await readFile(path));
  if (!decoded.ok) throw new FileError(decoded.reason);
  return sha256Hex(decoded.text);
}

function isNotFound(error: unknown): boolean {
  return /no such file|not found|os error 2\b|cannot find/i.test(String(error));
}

export function onFilesDropped(
  handler: (paths: string[]) => void,
): Promise<() => void> {
  return getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === "drop") handler(event.payload.paths);
  });
}
