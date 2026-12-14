import { use } from "react";
import { getCompareLibrary } from "@/tools/compare/repository";
import { CompareWorkspace } from "@/tools/compare/view/compare-workspace";

export default function CompareTool() {
  return <CompareWorkspace {...use(getCompareLibrary())} />;
}
