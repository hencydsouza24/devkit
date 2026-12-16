import { compareTool } from "@/tools/compare/tool";
import { convertTool } from "@/tools/convert/tool";
import { databasesTool } from "@/tools/databases/tool";
import { jsonEditorTool } from "@/tools/json-editor/tool";
import { notesTool } from "@/tools/notes/tool";
import type { Tool } from "./tool-registry";

export const tools: readonly Tool[] = [jsonEditorTool, compareTool, notesTool, convertTool, databasesTool];
