import { compareTool } from "@/tools/compare/tool";
import { jsonEditorTool } from "@/tools/json-editor/tool";
import type { Tool } from "./tool-registry";

export const tools: readonly Tool[] = [jsonEditorTool, compareTool];
