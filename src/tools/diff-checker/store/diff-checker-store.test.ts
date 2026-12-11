import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_DIFF_OPTIONS, useDiffCheckerStore } from "./diff-checker-store";

describe("useDiffCheckerStore", () => {
  beforeEach(() => {
    useDiffCheckerStore.setState({
      leftText: "",
      rightText: "",
      leftLabel: "Original",
      rightLabel: "Modified",
      viewMode: "edit",
      options: DEFAULT_DIFF_OPTIONS,
      undoStack: [],
    });
  });

  it("sets text and files per side", () => {
    useDiffCheckerStore.getState().setSideText("left", "hello");
    useDiffCheckerStore.getState().setSideFile("right", "notes.txt", "world");

    const state = useDiffCheckerStore.getState();
    expect(state.leftText).toBe("hello");
    expect(state.rightText).toBe("world");
    expect(state.rightLabel).toBe("notes.txt");
  });

  it("swaps texts and labels and clears undo stack", () => {
    const store = useDiffCheckerStore.getState();
    store.setSideFile("left", "a.txt", "alpha");
    store.setSideFile("right", "b.txt", "beta");
    store.applyMerge("right", "alpha");
    expect(useDiffCheckerStore.getState().undoStack).toHaveLength(1);

    useDiffCheckerStore.getState().swap();
    const state = useDiffCheckerStore.getState();
    expect(state.leftText).toBe("alpha");
    expect(state.rightText).toBe("alpha");
    expect(state.leftLabel).toBe("b.txt");
    expect(state.rightLabel).toBe("a.txt");
    expect(state.undoStack).toHaveLength(0);
  });

  it("applies and undoes a merge, and refuses undo if edited after merge", () => {
    const store = useDiffCheckerStore.getState();
    store.setSideText("left", "one\ntwo");
    store.setSideText("right", "one\n2");

    store.applyMerge("right", "one\ntwo");
    expect(useDiffCheckerStore.getState().rightText).toBe("one\ntwo");
    expect(useDiffCheckerStore.getState().undoStack).toHaveLength(1);

    expect(useDiffCheckerStore.getState().undoMerge()).toEqual({ ok: true, side: "right" });
    expect(useDiffCheckerStore.getState().rightText).toBe("one\n2");
    expect(useDiffCheckerStore.getState().undoStack).toHaveLength(0);

    useDiffCheckerStore.getState().applyMerge("right", "one\ntwo");
    useDiffCheckerStore.getState().setSideText("right", "edited manually");
    expect(useDiffCheckerStore.getState().undoMerge()).toEqual({
      ok: false,
      message: expect.stringContaining("edited after the merge"),
    });
  });

  it("bounds the undo history", () => {
    for (let n = 0; n < 13; n++) useDiffCheckerStore.getState().applyMerge("left", `v${n}`);
    expect(useDiffCheckerStore.getState().undoStack).toHaveLength(10);
  });

  it("clears one side or resets both sides", () => {
    const store = useDiffCheckerStore.getState();
    store.setSideFile("left", "a.txt", "one");
    store.setSideFile("right", "b.txt", "two");
    store.setViewMode("diff");

    store.clear("left");
    expect(useDiffCheckerStore.getState().leftText).toBe("");
    expect(useDiffCheckerStore.getState().leftLabel).toBe("Original");
    expect(useDiffCheckerStore.getState().rightText).toBe("two");

    store.clear();
    const state = useDiffCheckerStore.getState();
    expect(state.rightText).toBe("");
    expect(state.rightLabel).toBe("Modified");
    expect(state.viewMode).toBe("edit");
  });
});
