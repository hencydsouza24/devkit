import { describe, expect, it } from "vitest";
import type { DocumentSummary } from "@/lib/storage/documents";
import { filterLibrary } from "@/tools/json-editor/view/library-filter";

const item = (name: string, updatedAt: number): DocumentSummary => ({
  id: name,
  name,
  kind: "library",
  updatedAt,
  sizeBytes: 1,
});

const items = [item("Orders", 10), item("config.JSON", 30), item("jsonl export", 20)];

describe("filterLibrary", () => {
  it("sorts newest first when there is no query", () => {
    expect(filterLibrary(items, "").map((i) => i.name)).toEqual([
      "config.JSON",
      "jsonl export",
      "Orders",
    ]);
  });

  it("filters by name, case-insensitively, after trimming", () => {
    expect(filterLibrary(items, "  JSON ").map((i) => i.name)).toEqual([
      "config.JSON",
      "jsonl export",
    ]);
  });

  it("treats a whitespace-only query as no query", () => {
    expect(filterLibrary(items, "   ")).toHaveLength(3);
  });

  it("matches literally", () => {
    expect(filterLibrary([item("a.b", 1), item("axb", 2)], ".").map((i) => i.name)).toEqual(["a.b"]);
  });

  it("does not mutate its input and keeps order for equal timestamps", () => {
    const tied = [item("b", 5), item("a", 5)];
    const copy = [...tied];
    expect(filterLibrary(tied, "").map((i) => i.name)).toEqual(["b", "a"]);
    expect(tied).toEqual(copy);
  });
});
