import { lazy } from "react";
import type { Tool } from "@/app/tool-registry";

export const jsonEditorTool: Tool = {
  id: "json-editor",
  name: "JSON Editor",
  category: "format",
  component: lazy(() => import("@/tools/json-editor")),
};
