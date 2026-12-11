import { open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { readFile, stat, writeFile } from "@tauri-apps/plugin-fs";
import { SIZE_LIMITS, sha256Hex } from "@/tools/json-editor/logic/content";
import { decodeUtf8Strict } from "@/lib/files/decode";
import { isNotFoundError } from "@/lib/files/errors";
import { encodeForWrite } from "@/lib/files/format-policy";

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

export interface FileFilter {
  name: string;
  extensions: string[];
}

const JSON_FILTERS: FileFilter[] = [
  { name: "JSON", extensions: ["json", "jsonl", "ndjson"] },
  { name: "All files", extensions: ["*"] },
];

export function pickFileToOpen(filters: FileFilter[] = JSON_FILTERS): Promise<string | null> {
  return open({ multiple: false, directory: false, filters });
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

/** Writes the text (behind a UTF-8 BOM when asked) and returns the hash of the text alone. */
export async function saveFile(
  path: string,
  text: string,
  options: { bom?: boolean } = {},
): Promise<string> {
  await writeFile(path, encodeForWrite(text, options.bom === true));
  return sha256Hex(text);
}

export async function fileHash(path: string): Promise<string | null> {
  let size: number;
  try {
    ({ size } = await stat(path));
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
  if (size > SIZE_LIMITS.openFileBytes) throw new FileError("too-large");
  const decoded = decodeUtf8Strict(await readFile(path));
  if (!decoded.ok) throw new FileError(decoded.reason);
  return sha256Hex(decoded.text);
}

export function onFilesDropped(
  handler: (paths: string[]) => void,
): Promise<() => void> {
  return getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === "drop") handler(event.payload.paths);
  });
}
