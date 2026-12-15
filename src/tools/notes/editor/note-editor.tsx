// The only file that imports BlockNote, so the engine can be swapped here.
import type { PartialBlock } from "@blocknote/core";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";
import { useIsDark } from "@/lib/theme/theme";
import "./editor-theme.css";

export interface NoteEditorProps {
  /** A block document as JSON, or "" for a new note. Read once: key by note id. */
  content: string;
  onChange(content: string): void;
}

export function NoteEditor({ content, onChange }: NoteEditorProps) {
  const editor = useCreateBlockNote({
    initialContent: content ? (JSON.parse(content) as PartialBlock[]) : undefined,
    domAttributes: { editor: { "aria-label": "Note body" } },
  });
  const isDark = useIsDark();

  return (
    <BlockNoteView
      editor={editor}
      theme={isDark ? "dark" : "light"}
      // The emoji picker downloads its data from a CDN, which the app's CSP blocks.
      emojiPicker={false}
      onChange={() => onChange(JSON.stringify(editor.document))}
    />
  );
}
