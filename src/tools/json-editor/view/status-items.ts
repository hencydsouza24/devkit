import type { StatusItem } from "@/app/shell/status-store";
import { byteLength, SIZE_LIMITS } from "@/tools/json-editor/logic/content";
import { parseJson } from "@/lib/json/parse";
import type { LiveDocument } from "@/tools/json-editor/store/documents-store";
import { formatSize } from "@/lib/files/format-size";

export type StatusDocument = Pick<LiveDocument, "text" | "kind" | "dirty" | "tooLargeToStore"> & {
  missingOnDisk?: boolean;
};

export interface LibraryHealth {
  /** False when the library database is unavailable and the tool runs in memory. */
  persistent: boolean;
  /** True while the library is failing to save at least one document. */
  notSaving: boolean;
}

const LIBRARY_UNAVAILABLE: StatusItem = {
  id: "library",
  label: "Library unavailable, working in memory",
  status: "error",
};

function validity(text: string, bytes: number): StatusItem[] {
  if (bytes > SIZE_LIMITS.autosaveBytes) {
    return [{ id: "validity", label: "Not validated: over 10 MB", status: "pending" }];
  }
  if (text.trim() === "") return [{ id: "validity", label: "Empty document", status: "pending" }];
  const parsed = parseJson(text);
  if (!parsed.ok) {
    return [
      {
        id: "validity",
        label: `Invalid JSON at line ${parsed.line}, column ${parsed.column}`,
        status: "error",
      },
    ];
  }
  const items: StatusItem[] = [{ id: "validity", label: "Valid JSON", status: "valid" }];
  if (parsed.duplicateKeys.length > 0) {
    items.push({
      id: "duplicates",
      label: `Duplicate keys: last value wins; earlier values are removed on save (${parsed.duplicateKeys.join(", ")})`,
      status: "pending",
    });
  }
  return items;
}

const NOT_SAVING: StatusItem = {
  id: "autosave",
  label: "Library not saving: your text is kept in this session and will be retried",
  status: "error",
};

/** One status item per fact, each with text and (for states) a shape. */
export function buildStatusItems(
  doc: StatusDocument | null,
  health: LibraryHealth,
): StatusItem[] {
  const items: StatusItem[] = [];
  if (doc) {
    const bytes = byteLength(doc.text);
    items.push(...validity(doc.text, bytes));
    items.push({ id: "size", label: formatSize(bytes) });
    if (doc.kind === "file") {
      if (doc.missingOnDisk) {
        items.push({
          id: "file-missing",
          label: "File missing on disk: use Save As to save elsewhere",
          status: "error",
        });
      } else {
        items.push(
          doc.dirty
            ? { id: "file", label: "Unsaved changes to file", status: "pending" }
            : { id: "file", label: "Saved to file", status: "valid" },
        );
      }
    }
    if (doc.tooLargeToStore) {
      items.push({
        id: "too-large",
        label: "Too large to store in the library: kept in this session only",
        status: "error",
      });
    }
  }
  if (!health.persistent) items.push(LIBRARY_UNAVAILABLE);
  else if (health.notSaving) items.push(NOT_SAVING);
  return items;
}
