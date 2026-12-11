import { lazy } from "react";
import type { Tool } from "@/app/tool-registry";

export const diffCheckerTool: Tool = {
  id: "diff-checker",
  name: "Diff Checker",
  category: "text",
  component: lazy(() => import("./index")),
};
