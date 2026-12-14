import { lazy } from "react";
import type { Tool } from "@/app/tool-registry";
import { COMPARE_TOOL_ID } from "@/lib/compare-handoff";

export const compareTool: Tool = {
  id: COMPARE_TOOL_ID,
  name: "Compare",
  category: "text",
  component: lazy(() => import("./index")),
};
