import type { ComponentType } from "react";
import type { Category } from "@/ui/category";

export interface Tool {
  id: string;
  name: string;
  category: Category;
  component: ComponentType;
  /** A section this tool adds to the Settings page. */
  settings?: ComponentType;
}
