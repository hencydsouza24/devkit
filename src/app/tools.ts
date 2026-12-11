import { diffCheckerTool } from "@/tools/diff-checker/tool";
import { jsonEditorTool } from "@/tools/json-editor/tool";
import type { Tool } from "./tool-registry";

export const tools: readonly Tool[] = [jsonEditorTool, diffCheckerTool];
