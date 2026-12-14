import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_DIFF_OPTIONS, useDiffCheckerStore } from "./diff-checker-store";

describe("useDiffCheckerStore", () => {
  beforeEach(() => {
    useDiffCheckerStore.setState({
      leftText: "",
      rightText: "",
      leftLabel: "Original",
      rightLabel: "Modified",
      options: DEFAULT_DIFF_OPTIONS,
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

  it("swaps texts and labels", () => {
    const store = useDiffCheckerStore.getState();
    store.setSideFile("left", "a.txt", "alpha");
    store.setSideFile("right", "b.txt", "beta");

    useDiffCheckerStore.getState().swap();
    const state = useDiffCheckerStore.getState();
    expect(state.leftText).toBe("beta");
    expect(state.rightText).toBe("alpha");
    expect(state.leftLabel).toBe("b.txt");
    expect(state.rightLabel).toBe("a.txt");
  });

  it("clears one side or resets both sides", () => {
    const store = useDiffCheckerStore.getState();
    store.setSideFile("left", "a.txt", "one");
    store.setSideFile("right", "b.txt", "two");

    store.clear("left");
    expect(useDiffCheckerStore.getState().leftText).toBe("");
    expect(useDiffCheckerStore.getState().leftLabel).toBe("Original");
    expect(useDiffCheckerStore.getState().rightText).toBe("two");

    store.clear();
    const state = useDiffCheckerStore.getState();
    expect(state.rightText).toBe("");
    expect(state.rightLabel).toBe("Modified");
  });
});
