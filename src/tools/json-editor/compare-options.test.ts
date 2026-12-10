import { describe, expect, it, vi } from "vitest";
import {
  COMPARE_OPTIONS_KEY,
  DEFAULT_COMPARE_OPTIONS,
  createCompareOptionsStore,
  parseCompareOptions,
  serializeCompareOptions,
} from "@/tools/json-editor/compare-options";
import { createMemoryWorkspaceStateRepository } from "@/tools/json-editor/memory-repositories";

describe("parseCompareOptions", () => {
  it("defaults to the data view, split, word precision and everything off", () => {
    expect(parseCompareOptions(null)).toEqual({
      view: "data",
      layout: "split",
      precision: "word",
      ignoreWhitespace: false,
      ignoreCase: false,
      hideUnchanged: false,
      wrap: false,
    });
  });

  it("round-trips every option", () => {
    const options = {
      view: "text",
      layout: "unified",
      precision: "char",
      ignoreWhitespace: true,
      ignoreCase: true,
      hideUnchanged: true,
      wrap: true,
    } as const;
    expect(parseCompareOptions(serializeCompareOptions(options))).toEqual(options);
  });

  it("falls back to the defaults for garbage", () => {
    for (const raw of ["", "{", "null", "[]", "42", '"text"', "{}"]) {
      expect(parseCompareOptions(raw)).toEqual(DEFAULT_COMPARE_OPTIONS);
    }
  });

  it("ignores options written by another version", () => {
    const future = JSON.stringify({ version: 2, view: "text", layout: "unified" });
    expect(parseCompareOptions(future)).toEqual(DEFAULT_COMPARE_OPTIONS);
  });

  it("keeps the valid fields and defaults the invalid ones", () => {
    const mixed = JSON.stringify({ version: 1, view: "text", layout: "sideways", precision: 3, wrap: "yes", ignoreCase: true });
    expect(parseCompareOptions(mixed)).toEqual({
      ...DEFAULT_COMPARE_OPTIONS,
      view: "text",
      ignoreCase: true,
    });
  });
});

describe("compare options store", () => {
  it("loads what was saved", async () => {
    const state = createMemoryWorkspaceStateRepository();
    await state.set(COMPARE_OPTIONS_KEY, serializeCompareOptions({ ...DEFAULT_COMPARE_OPTIONS, view: "text" }));
    const store = await createCompareOptionsStore(state);
    expect(store.getState().options.view).toBe("text");
  });

  it("applies a change at once and persists it", async () => {
    const state = createMemoryWorkspaceStateRepository();
    const store = await createCompareOptionsStore(state);
    store.getState().update({ layout: "unified", ignoreWhitespace: true });
    expect(store.getState().options).toEqual({ ...DEFAULT_COMPARE_OPTIONS, layout: "unified", ignoreWhitespace: true });
    await vi.waitFor(async () =>
      expect(parseCompareOptions(await state.get(COMPARE_OPTIONS_KEY))).toEqual(store.getState().options),
    );
  });

  it("keeps the value and reports when persisting fails", async () => {
    const state = createMemoryWorkspaceStateRepository();
    const failing = { get: state.get, set: () => Promise.reject(new Error("db down")) };
    const onError = vi.fn();
    const store = await createCompareOptionsStore(failing, onError);
    store.getState().update({ wrap: true });
    expect(store.getState().options.wrap).toBe(true);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
  });

  it("starts from the defaults when reading fails", async () => {
    const failing = { get: () => Promise.reject(new Error("db down")), set: async () => {} };
    const store = await createCompareOptionsStore(failing);
    expect(store.getState().options).toEqual(DEFAULT_COMPARE_OPTIONS);
  });
});
