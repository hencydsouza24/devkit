import { use } from "react";
import { getRuntime } from "@/tools/json-editor/bootstrap";
import { JsonEditor } from "@/tools/json-editor/editor/json-editor";
import { Workspace } from "@/tools/json-editor/view/workspace";

export default function JsonEditorTool() {
  return <Workspace runtime={use(getRuntime())} editor={JsonEditor} />;
}
