import { lazy } from "react";
import type { Tool } from "@/app/tool-registry";

export const convertTool: Tool = {
  id: "convert",
  name: "Convert",
  category: "convert",
  component: lazy(() => import("./index")),
};
