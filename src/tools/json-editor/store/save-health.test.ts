import { describe, expect, it } from "vitest";
import {
  applySaveEvent,
  createSaveHealthStore,
} from "@/tools/json-editor/store/save-health";

describe("applySaveEvent", () => {
  it("adds a failing id once", () => {
    const once = applySaveEvent([], { type: "failed", id: "a" });
    expect(once).toEqual(["a"]);
    expect(applySaveEvent(once, { type: "failed", id: "a" })).toBe(once);
  });

  it("clears an id only when that id saves", () => {
    const both = applySaveEvent(applySaveEvent([], { type: "failed", id: "a" }), {
      type: "failed",
      id: "b",
    });
    expect(applySaveEvent(both, { type: "saved", id: "a" })).toEqual(["b"]);
    expect(applySaveEvent(both, { type: "saved", id: "c" })).toBe(both);
  });
});

describe("save health store", () => {
  it("follows failures and recoveries and keeps its state when nothing changes", () => {
    const store = createSaveHealthStore();
    const initial = store.getState();
    store.getState().record({ type: "saved", id: "a" });
    expect(store.getState()).toBe(initial);
    store.getState().record({ type: "failed", id: "a" });
    expect(store.getState().failing).toEqual(["a"]);
    store.getState().record({ type: "saved", id: "a" });
    expect(store.getState().failing).toEqual([]);
  });
});
