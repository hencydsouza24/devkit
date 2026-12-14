import { useState } from "react";
import { Button } from "@/ui/atoms/button/button";
import { ConfirmDialog } from "@/ui/molecules/confirm-dialog/confirm-dialog";
import { InlineRename } from "@/ui/molecules/inline-rename/inline-rename";
import { Input } from "@/ui/atoms/input/input";
import { formatSize } from "@/lib/files/format-size";
import type { DocKind } from "@/lib/storage/documents";

export interface LibraryItem {
  id: string;
  name: string;
  /** Shown before the date; left out for lists with one kind of thing. */
  kind?: DocKind;
  updatedAt: number;
  sizeBytes: number;
}

export interface LibraryListProps {
  items: LibraryItem[];
  /** Plural name of what is listed. */
  noun?: string;
  deleteDescription?: string;
  query: string;
  onQueryChange(q: string): void;
  onOpen(id: string): void;
  onRename(id: string, name: string): void;
  onDelete(id: string): void;
  formatUpdatedAt?: (updatedAt: number) => string;
}

const KIND_LABELS: Record<DocKind, string> = {
  scratch: "Scratch",
  library: "Library",
  file: "File",
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function defaultFormatUpdatedAt(updatedAt: number): string {
  return dateFormat.format(updatedAt);
}

export function LibraryList({
  items,
  noun = "documents",
  deleteDescription = "The document is removed from your library.",
  query,
  onQueryChange,
  onOpen,
  onRename,
  onDelete,
  formatUpdatedAt = defaultFormatUpdatedAt,
}: LibraryListProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const deleting = items.find((item) => item.id === deletingId);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <search>
        <Input
          type="search"
          aria-label={`Search ${noun}`}
          placeholder={`Search ${noun}`}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </search>
      {items.length === 0 ? (
        <p className="px-1 text-sm text-ink-muted">
          {query === "" ? `No ${noun}` : `No ${noun} match “${query}”`}
        </p>
      ) : (
        <ul aria-label={noun.charAt(0).toUpperCase() + noun.slice(1)} className="divide-y divide-rule overflow-auto p-1">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-end gap-1 py-2">
              <div className="min-w-0 basis-full">
                {renamingId === item.id ? (
                  <InlineRename
                    value={item.name}
                    ariaLabel={`Rename ${item.name}`}
                    onCommit={(name) => {
                      setRenamingId(null);
                      onRename(item.id, name);
                    }}
                    onCancel={() => setRenamingId(null)}
                    className="w-full"
                  />
                ) : (
                  <button
                    type="button"
                    aria-label={`Open ${item.name}`}
                    onClick={() => onOpen(item.id)}
                    className="block w-full truncate rounded-control px-1 text-left text-sm font-medium text-ink hover:underline"
                  >
                    {item.name}
                  </button>
                )}
                <p className="mt-1 px-1 font-mono text-xs text-ink-muted">
                  {item.kind ? `${KIND_LABELS[item.kind]} · ` : null}
                  {formatUpdatedAt(item.updatedAt)} ·{" "}
                  {formatSize(item.sizeBytes)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Rename ${item.name}`}
                onClick={() => setRenamingId(item.id)}
              >
                Rename
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${item.name}`}
                onClick={() => setDeletingId(item.id)}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== undefined}
        title={`Delete "${deleting?.name ?? ""}"?`}
        description={deleteDescription}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeletingId(null)}
        onConfirm={() => {
          if (deleting) onDelete(deleting.id);
          setDeletingId(null);
        }}
      />
    </div>
  );
}
