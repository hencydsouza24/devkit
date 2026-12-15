import { use } from "react";
import { getNoteLibrary } from "@/tools/notes/repository";
import { NotesWorkspace } from "@/tools/notes/view/notes-workspace";

export default function NotesTool() {
  return <NotesWorkspace {...use(getNoteLibrary())} />;
}
