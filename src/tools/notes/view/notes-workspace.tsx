import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useShellStore } from "@/app/shell/shell-store";
import { COMPARE_TOOL_ID, requestCompare } from "@/lib/compare-handoff";
import { useShortcuts } from "@/lib/shortcuts/use-shortcuts";
import type { Note, NoteRepository, NoteVersion } from "@/lib/storage/notes";
import { NoteEditor } from "@/tools/notes/editor/note-editor";
import { createAutosaver, type SaveStatus } from "@/tools/notes/logic/autosave";
import { blocksToText } from "@/tools/notes/logic/blocks-to-text";
import { NOTES_QUERY_KEY } from "@/tools/notes/repository";
import { HistoryPanel, versionsKey } from "@/tools/notes/view/history-panel";
import { Button } from "@/ui/atoms/button/button";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";
import { LibraryList } from "@/ui/organisms/library-list/library-list";

export interface NotesWorkspaceProps {
  repository: NoteRepository;
  persistent?: boolean;
  delayMs?: number;
}

const STATUS = {
  saved: { status: "valid", label: "Saved" },
  saving: { status: "pending", label: "Saving" },
  failed: { status: "error", label: "Not saved. Press Cmd+S to retry." },
} as const;

function isReadable(content: string): boolean {
  if (!content) return true;
  try {
    return Array.isArray(JSON.parse(content));
  } catch {
    return false;
  }
}

export function NotesWorkspace({ repository, persistent = true, delayMs = 400 }: NotesWorkspaceProps) {
  const client = useQueryClient();
  const [open, setOpen] = useState<Note | null>(null);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [query, setQuery] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  // The editor reads its content once, so a restore has to remount it.
  const [revision, setRevision] = useState(0);
  const refresh = () => client.invalidateQueries({ queryKey: NOTES_QUERY_KEY });
  const [saver] = useState(() =>
    createAutosaver(
      async (note) => {
        await repository.save(note);
        void refresh();
      },
      delayMs,
      setStatus,
    ),
  );
  const { data: notes, isError } = useQuery({
    queryKey: NOTES_QUERY_KEY,
    queryFn: () => repository.list(),
    staleTime: 0,
  });

  async function openNote(id: string) {
    // A failed save keeps the note on screen rather than leaving its edit behind.
    try {
      await saver.flush();
    } catch {
      return;
    }
    setOpen(await repository.get(id));
  }

  async function newNote() {
    const note = { id: crypto.randomUUID(), name: "Untitled", content: "" };
    try {
      await saver.flush();
      await repository.save(note);
    } catch {
      setStatus("failed");
      return;
    }
    setQuery("");
    setOpen(note);
    await refresh();
  }

  function edit(patch: Partial<Note>) {
    if (!open) return;
    const next = { ...open, ...patch };
    setOpen(next);
    saver.change(next);
  }

  async function rename(id: string, name: string) {
    if (open?.id === id) return edit({ name });
    await repository.rename(id, name);
    await refresh();
  }

  async function remove(id: string) {
    await saver.discard(id);
    await repository.remove(id);
    if (open?.id === id) {
      setOpen(null);
      setStatus("saved");
    }
    await refresh();
  }

  async function saveVersion(note: Note, message: string) {
    const [latest] = await repository.versions(note.id);
    if (latest?.content === note.content && latest.name === note.name) return;
    await repository.addVersion(note, message);
    await client.invalidateQueries({ queryKey: versionsKey(note.id) });
  }

  async function restore(version: NoteVersion) {
    if (!open) return;
    // What is on screen is kept first, so a restore never loses text.
    await saveVersion(open, "Before restore");
    edit({ name: version.name, content: version.content });
    setRevision((n) => n + 1);
  }

  function diff(version: NoteVersion) {
    if (!open) return;
    requestCompare({
      leftText: blocksToText(version.content),
      rightText: blocksToText(open.content),
      leftLabel: version.message,
      rightLabel: "Now",
      view: "text",
    });
    useShellStore.getState().setActiveId(COMPARE_TOOL_ID);
  }

  // Start on the latest note.
  const latestId = notes?.[0]?.id;
  const [started, setStarted] = useState(false);
  if (!started && notes) setStarted(true);
  useEffect(() => {
    if (started && latestId) void repository.get(latestId).then((note) => setOpen((now) => now ?? note));
    // Only the first load opens a note by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  // Leaving the tool, the window or the app writes what is pending.
  useEffect(() => {
    const flush = () => void saver.flush().catch(() => {});
    window.addEventListener("blur", flush);
    const closing = isTauri()
      ? getCurrentWindow().onCloseRequested(async (event) => {
          event.preventDefault();
          try {
            await saver.flush();
          } catch {
            return;
          }
          await getCurrentWindow().destroy();
        })
      : null;
    return () => {
      window.removeEventListener("blur", flush);
      void closing?.then((unlisten) => unlisten());
      flush();
    };
  }, [saver]);

  useShortcuts([
    { combo: "Mod+N", description: "New note", run: () => void newNote() },
    { combo: "Mod+S", description: "Save note", run: () => void saver.flush().catch(() => {}) },
  ]);

  const needle = query.trim().toLowerCase();

  return (
    <div className="flex min-h-0 flex-1">
      <aside aria-label="Your notes" className="flex w-64 shrink-0 flex-col gap-3 overflow-hidden border-r border-rule p-3">
        <Button onClick={() => void newNote()}>New note</Button>
        {isError ? (
          <StatusBadge status="error" label="Could not read your notes" />
        ) : (
          <LibraryList
            noun="notes"
            deleteDescription="The note is deleted for good."
            items={(notes ?? []).filter((note) => note.name.toLowerCase().includes(needle))}
            query={query}
            onQueryChange={setQuery}
            onOpen={(id) => void openNote(id)}
            onRename={(id, name) => void rename(id, name)}
            onDelete={(id) => void remove(id)}
          />
        )}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {persistent ? null : (
          <p className="px-6 pt-3">
            <StatusBadge status="error" label="The database is unavailable: notes last until you quit." />
          </p>
        )}
        {open ? (
          <>
            <div className="flex items-center gap-4 px-6 pt-5 pb-2">
              <input
                aria-label="Note title"
                value={open.name}
                onChange={(event) => edit({ name: event.target.value })}
                className="min-w-0 flex-1 rounded-control bg-transparent px-1 text-xl font-bold"
              />
              <p role="status">
                <StatusBadge {...STATUS[status]} />
              </p>
              <Button variant="secondary" size="sm" aria-pressed={historyOpen} onClick={() => setHistoryOpen((v) => !v)}>
                History
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-2">
              {isReadable(open.content) ? (
                <NoteEditor key={`${open.id}:${revision}`} content={open.content} onChange={(content) => edit({ content })} />
              ) : (
                <p className="px-6">
                  <StatusBadge status="error" label="This note's content could not be read. It was left as it is." />
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="p-7 text-ink-muted">Pick a note, or press Cmd+N to write a new one.</p>
        )}
      </div>
      {open && historyOpen && isReadable(open.content) ? (
        <HistoryPanel
          repository={repository}
          noteId={open.id}
          onSaveVersion={(message) => void saveVersion(open, message).catch(() => setStatus("failed"))}
          onDiff={diff}
          onRestore={(version) => void restore(version).catch(() => setStatus("failed"))}
        />
      ) : null}
    </div>
  );
}
