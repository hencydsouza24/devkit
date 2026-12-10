import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver } from "@/tools/json-editor/store/autosaver";

describe("autosaver", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves once, 1000 ms after a single schedule", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const autosaver = createAutosaver({ save });
    autosaver.schedule("a");
    await vi.advanceTimersByTimeAsync(999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("a");
    expect(autosaver.pending()).toEqual([]);
  });

  it("debounces repeated schedules into one save after the last", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const autosaver = createAutosaver({ save });
    autosaver.schedule("a");
    await vi.advanceTimersByTimeAsync(600);
    autosaver.schedule("a");
    await vi.advanceTimersByTimeAsync(600);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves different ids independently", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const autosaver = createAutosaver({ save });
    autosaver.schedule("a");
    await vi.advanceTimersByTimeAsync(500);
    autosaver.schedule("b");
    await vi.advanceTimersByTimeAsync(500);
    expect(save.mock.calls).toEqual([["a"]]);
    await vi.advanceTimersByTimeAsync(500);
    expect(save.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("flush saves pending ids immediately and clears their timers", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const autosaver = createAutosaver({ save });
    autosaver.schedule("a");
    autosaver.schedule("b");
    expect(autosaver.pending().sort()).toEqual(["a", "b"]);
    await autosaver.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosaver.pending()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("rejects flush when a save fails and keeps that id pending", async () => {
    const save = vi.fn((id: string) =>
      id === "bad" ? Promise.reject(new Error("disk full")) : Promise.resolve(),
    );
    const autosaver = createAutosaver({ save });
    autosaver.schedule("bad");
    autosaver.schedule("good");
    await expect(autosaver.flush()).rejects.toThrow("disk full");
    expect(autosaver.pending()).toEqual(["bad"]);
  });

  it("keeps an id pending when an edit arrives during its save", async () => {
    let finish: () => void = () => {};
    const save = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const autosaver = createAutosaver({ save });
    autosaver.schedule("a");
    await vi.advanceTimersByTimeAsync(1000);
    autosaver.schedule("a");
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(autosaver.pending()).toEqual(["a"]);
  });

  it("reports a failed timer-driven save to onError and keeps the id pending", async () => {
    const onError = vi.fn();
    const save = vi.fn().mockRejectedValue(new Error("nope"));
    const autosaver = createAutosaver({ save, onError });
    autosaver.schedule("a");
    await vi.advanceTimersByTimeAsync(1000);
    expect(onError).toHaveBeenCalledWith("a", expect.any(Error));
    expect(autosaver.pending()).toEqual(["a"]);
  });
});
