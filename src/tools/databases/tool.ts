import { lazy } from "react";
import type { Tool } from "@/app/tool-registry";

export const databasesTool: Tool = {
  id: "databases",
  name: "Databases",
  category: "network",
  component: lazy(() => import("./index")),
};
