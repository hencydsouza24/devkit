import { lazy } from "react";
import type { Tool } from "@/app/tool-registry";

export const notesTool: Tool = {
  id: "notes",
  name: "Notes",
  category: "text",
  component: lazy(() => import("./index")),
};
