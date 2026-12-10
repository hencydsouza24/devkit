import type { DocumentSummary } from "@/lib/storage/documents";

/** Newest first; a trimmed, case-insensitive name filter. Never mutates its input. */
export function filterLibrary(
  items: readonly DocumentSummary[],
  query: string,
): DocumentSummary[] {
  const needle = query.trim().toLowerCase();
  return items
    .filter((item) => needle === "" || item.name.toLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
