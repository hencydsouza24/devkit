import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { NoteRepository, NoteVersion } from "@/lib/storage/notes";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";

export const versionsKey = (noteId: string) => ["note-versions", noteId] as const;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export interface HistoryPanelProps {
  repository: NoteRepository;
  noteId: string;
  onSaveVersion(message: string): void;
  onDiff(version: NoteVersion): void;
  onRestore(version: NoteVersion): void;
}

export function HistoryPanel({ repository, noteId, onSaveVersion, onDiff, onRestore }: HistoryPanelProps) {
  const [message, setMessage] = useState("");
  const { data, isError } = useQuery({
    queryKey: versionsKey(noteId),
    queryFn: () => repository.versions(noteId),
    staleTime: 0,
  });

  return (
    <aside aria-label="Version history" className="flex w-64 shrink-0 animate-fade flex-col gap-3 overflow-hidden border-l border-rule p-3">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSaveVersion(message.trim() || "Saved version");
          setMessage("");
        }}
      >
        <Input
          aria-label="Version message"
          placeholder="What changed?"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <Button type="submit">Save version</Button>
      </form>
      {isError ? <StatusBadge status="error" label="Could not read the history" /> : null}
      {data?.length === 0 ? <p className="text-sm text-ink-muted">No versions yet</p> : null}
      <ul aria-label="Versions" className="min-h-0 divide-y divide-rule overflow-auto p-1">
        {data?.map((version) => (
          <li key={version.id} className="py-2">
            <p className="break-words text-sm font-medium">{version.message}</p>
            <p className="font-mono text-xs text-ink-muted">{dateFormat.format(version.createdAt)}</p>
            <div className="mt-1 flex justify-end gap-1">
              <Button variant="ghost" size="sm" aria-label={`Diff ${version.message}`} onClick={() => onDiff(version)}>
                Diff
              </Button>
              <Button variant="ghost" size="sm" aria-label={`Restore ${version.message}`} onClick={() => onRestore(version)}>
                Restore
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
