import { describe, expect, it } from "vitest";
import { SIZE_LIMITS } from "@/tools/json-editor/logic/content";
import {
  buildStatusItems,
  type StatusDocument,
} from "@/tools/json-editor/view/status-items";

const base: StatusDocument = {
  text: '{"a":1}',
  kind: "scratch",
  dirty: false,
  tooLargeToStore: false,
};

type Overrides = Partial<StatusDocument> & { persistent?: boolean; notSaving?: boolean };

const input = ({ persistent = true, notSaving = false, ...doc }: Overrides = {}) =>
  buildStatusItems({ ...base, ...doc }, { persistent, notSaving });

const byId = (items: ReturnType<typeof buildStatusItems>, id: string) =>
  items.find((item) => item.id === id);

describe("buildStatusItems", () => {
  it("reports valid JSON and its size", () => {
    const items = input();
    expect(byId(items, "validity")).toEqual({ id: "validity", label: "Valid JSON", status: "valid" });
    expect(byId(items, "size")?.label).toBe("7 B");
    expect(byId(items, "duplicates")).toBeUndefined();
    expect(byId(items, "library")).toBeUndefined();
  });

  it("reports the line and column of a syntax error", () => {
    const items = input({ text: '{\n  "a": ,\n}' });
    const validity = byId(items, "validity");
    expect(validity?.status).toBe("error");
    expect(validity?.label).toMatch(/^Invalid JSON at line 2, column \d+$/);
  });

  it("reports an empty document with a shape", () => {
    expect(byId(input({ text: " \n" }), "validity")).toEqual({
      id: "validity",
      label: "Empty document",
      status: "pending",
    });
  });

  it("warns about duplicate keys and names them", () => {
    const items = input({ text: '{"a":1,"a":2,"b":1,"b":2}' });
    expect(byId(items, "validity")?.status).toBe("valid");
    expect(byId(items, "duplicates")).toEqual({
      id: "duplicates",
      label: "Duplicate keys: last value wins; earlier values are removed on save (a, b)",
      status: "pending",
    });
  });

  it("shows dirty or saved state for file documents only", () => {
    expect(byId(input({ kind: "file", dirty: true }), "file")).toEqual({
      id: "file",
      label: "Unsaved changes to file",
      status: "pending",
    });
    expect(byId(input({ kind: "file", dirty: false }), "file")).toEqual({
      id: "file",
      label: "Saved to file",
      status: "valid",
    });
    expect(byId(input({ kind: "library", dirty: true }), "file")).toBeUndefined();
  });

  it("says the library is unavailable when running in memory", () => {
    expect(byId(input({ persistent: false }), "library")).toEqual({
      id: "library",
      label: "Library unavailable, working in memory",
      status: "error",
    });
  });

  it("says the library is not saving while saves are failing", () => {
    expect(byId(input({ notSaving: true }), "autosave")).toEqual({
      id: "autosave",
      label: "Library not saving: your text is kept in this session and will be retried",
      status: "error",
    });
    expect(byId(input({ notSaving: false }), "autosave")).toBeUndefined();
  });

  it("does not add the not-saving notice on top of the unavailable library", () => {
    const items = input({ persistent: false, notSaving: true });
    expect(byId(items, "autosave")).toBeUndefined();
    expect(byId(items, "library")).toBeDefined();
  });

  it("flags a document that is too large to store", () => {
    expect(byId(input({ tooLargeToStore: true }), "too-large")).toEqual({
      id: "too-large",
      label: "Too large to store in the library: kept in this session only",
      status: "error",
    });
  });

  it("does not parse a document over the autosave limit", () => {
    const text = " ".repeat(SIZE_LIMITS.autosaveBytes + 1);
    const items = input({ text, tooLargeToStore: true });
    expect(byId(items, "validity")).toEqual({
      id: "validity",
      label: "Not validated: over 10 MB",
      status: "pending",
    });
    expect(byId(items, "size")?.label).toBe("10.5 MB");
  });

  it("always reports the library state even without a document", () => {
    expect(buildStatusItems(null, { persistent: false, notSaving: false })).toEqual([
      { id: "library", label: "Library unavailable, working in memory", status: "error" },
    ]);
    expect(buildStatusItems(null, { persistent: true, notSaving: false })).toEqual([]);
  });

  it("reports when a file document is missing on disk", () => {
    const items = input({ kind: "file", missingOnDisk: true });
    expect(byId(items, "file-missing")).toEqual({
      id: "file-missing",
      label: "File missing on disk: use Save As to save elsewhere",
      status: "error",
    });
    expect(byId(items, "file")).toBeUndefined();
  });
});
