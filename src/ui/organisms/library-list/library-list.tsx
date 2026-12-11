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
  kind: DocKind;
  updatedAt: number;
  sizeBytes: number;
}

export interface LibraryListProps {
  items: LibraryItem[];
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
          aria-label="Search documents"
          placeholder="Search documents"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </search>
      {items.length === 0 ? (
        <p className="px-1 text-sm text-ink-muted">
          {query === "" ? "No documents" : `No documents match “${query}”`}
        </p>
      ) : (
        <ul aria-label="Documents" className="divide-y divide-rule overflow-auto">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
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
                    className="block w-full truncate rounded-control text-left text-sm font-medium text-ink hover:underline"
                  >
                    {item.name}
                  </button>
                )}
                <p className="font-mono text-xs text-ink-muted">
                  {KIND_LABELS[item.kind]} · {formatUpdatedAt(item.updatedAt)} ·{" "}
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
        description="The document is removed from your library."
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
