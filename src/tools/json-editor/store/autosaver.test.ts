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

  describe("serialized saves", () => {
    function slowSave() {
      const gates: { resolve: () => void; reject: (e: Error) => void }[] = [];
      let active = 0;
      let maxActive = 0;
      const seen: string[] = [];
      const save = vi.fn((id: string) => {
        seen.push(id);
        active += 1;
        maxActive = Math.max(maxActive, active);
        return new Promise<void>((resolve, reject) => {
          gates.push({
            resolve: () => {
              active -= 1;
              resolve();
            },
            reject: (error) => {
              active -= 1;
              reject(error);
            },
          });
        });
      });
      return { save, gates, maxActive: () => maxActive, seen };
    }

    it("does not overlap a flush with a save already running for the same id", async () => {
      const slow = slowSave();
      const autosaver = createAutosaver({ save: slow.save });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      autosaver.schedule("a");
      const flushed = autosaver.flush();
      await vi.advanceTimersByTimeAsync(0);
      expect(slow.save).toHaveBeenCalledTimes(1);
      slow.gates[0]?.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(slow.save).toHaveBeenCalledTimes(2);
      slow.gates[1]?.resolve();
      await flushed;
      expect(slow.maxActive()).toBe(1);
      expect(autosaver.pending()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("runs the second debounce round only after a slow first save, reading content at save time", async () => {
      let content = "v1";
      const written: string[] = [];
      const gates: (() => void)[] = [];
      const save = vi.fn(() => {
        const snapshot = content;
        return new Promise<void>((resolve) => {
          gates.push(() => {
            written.push(snapshot);
            resolve();
          });
        });
      });
      const autosaver = createAutosaver({ save });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      content = "v2";
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      expect(save).toHaveBeenCalledTimes(1);
      content = "v3";
      gates[0]?.();
      await vi.advanceTimersByTimeAsync(0);
      expect(save).toHaveBeenCalledTimes(2);
      gates[1]?.();
      await vi.advanceTimersByTimeAsync(0);
      expect(written).toEqual(["v1", "v3"]);
      expect(autosaver.pending()).toEqual([]);
    });

    it("keeps the id pending when the failing save was the latest", async () => {
      const slow = slowSave();
      const autosaver = createAutosaver({ save: slow.save, onError: () => undefined });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      slow.gates[0]?.reject(new Error("boom"));
      await vi.advanceTimersByTimeAsync(0);
      expect(autosaver.pending()).toEqual(["a"]);
    });

    it("a failed save followed by a newer successful one leaves nothing pending", async () => {
      const slow = slowSave();
      const autosaver = createAutosaver({ save: slow.save, onError: () => undefined });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      autosaver.schedule("a");
      slow.gates[0]?.reject(new Error("boom"));
      await vi.advanceTimersByTimeAsync(1000);
      expect(slow.save).toHaveBeenCalledTimes(2);
      slow.gates[1]?.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(autosaver.pending()).toEqual([]);
      expect(slow.maxActive()).toBe(1);
    });
  });

  describe("retry after a failed background save", () => {
    it("retries with 2 s, 4 s, 8 s backoff, reports each failure, and stops after success", async () => {
      const onError = vi.fn();
      const save = vi
        .fn<(id: string) => Promise<void>>()
        .mockRejectedValueOnce(new Error("1"))
        .mockRejectedValueOnce(new Error("2"))
        .mockRejectedValueOnce(new Error("3"))
        .mockResolvedValue(undefined);
      const autosaver = createAutosaver({ save, onError });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      expect(save).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1999);
      expect(save).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(3999);
      expect(save).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(8000);
      expect(save).toHaveBeenCalledTimes(4);
      expect(onError).toHaveBeenCalledTimes(3);
      expect(autosaver.pending()).toEqual([]);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(save).toHaveBeenCalledTimes(4);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("caps the backoff at 30 s", async () => {
      const save = vi.fn().mockRejectedValue(new Error("down"));
      const autosaver = createAutosaver({ save, onError: () => undefined });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 16_000);
      expect(save).toHaveBeenCalledTimes(5);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(save).toHaveBeenCalledTimes(5);
      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(6);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(save).toHaveBeenCalledTimes(7);
    });

    it("a new schedule resets the backoff", async () => {
      const save = vi.fn().mockRejectedValue(new Error("down"));
      const autosaver = createAutosaver({ save, onError: () => undefined });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000);
      expect(save).toHaveBeenCalledTimes(3);
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      expect(save).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(2000);
      expect(save).toHaveBeenCalledTimes(5);
    });
  });

  describe("flush(id) and cancel", () => {
    it("flush(id) saves only that id and ignores another id's failure", async () => {
      const save = vi.fn((id: string) =>
        id === "bad" ? Promise.reject(new Error("nope")) : Promise.resolve(),
      );
      const autosaver = createAutosaver({ save, onError: () => undefined });
      autosaver.schedule("bad");
      autosaver.schedule("good");
      await autosaver.flush("good");
      expect(save.mock.calls).toEqual([["good"]]);
      expect(autosaver.pending()).toEqual(["bad"]);
    });

    it("flush(id) rejects when that id fails and keeps it pending", async () => {
      const save = vi.fn().mockRejectedValue(new Error("nope"));
      const autosaver = createAutosaver({ save });
      autosaver.schedule("a");
      await expect(autosaver.flush("a")).rejects.toThrow("nope");
      expect(autosaver.pending()).toEqual(["a"]);
    });

    it("flush of an unknown id resolves without saving", async () => {
      const save = vi.fn().mockResolvedValue(undefined);
      await createAutosaver({ save }).flush("ghost");
      expect(save).not.toHaveBeenCalled();
    });

    it("cancel drops the timer and the pending marker without saving", async () => {
      const save = vi.fn().mockResolvedValue(undefined);
      const autosaver = createAutosaver({ save });
      autosaver.schedule("a");
      autosaver.cancel("a");
      expect(autosaver.pending()).toEqual([]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(save).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it("cancel stops a pending retry", async () => {
      const save = vi.fn().mockRejectedValue(new Error("down"));
      const autosaver = createAutosaver({ save, onError: () => undefined });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      autosaver.cancel("a");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(save).toHaveBeenCalledTimes(1);
    });
  });

  describe("onSaved", () => {
    it("is called with the id after each successful save, not after a failed one", async () => {
      const onSaved = vi.fn();
      const save = vi
        .fn<(id: string) => Promise<void>>()
        .mockRejectedValueOnce(new Error("disk full"))
        .mockResolvedValue(undefined);
      const autosaver = createAutosaver({ save, onSaved, onError: () => undefined });
      autosaver.schedule("a");
      await vi.advanceTimersByTimeAsync(1000);
      expect(onSaved).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect(onSaved.mock.calls).toEqual([["a"]]);
    });

    it("is called for a successful flush", async () => {
      const onSaved = vi.fn();
      const autosaver = createAutosaver({ save: async () => undefined, onSaved });
      autosaver.schedule("a");
      autosaver.schedule("b");
      await autosaver.flush();
      expect(onSaved.mock.calls.map(([id]) => id).sort()).toEqual(["a", "b"]);
    });

    it("does not turn a throwing hook into a failed save", async () => {
      const onError = vi.fn();
      const autosaver = createAutosaver({
        save: async () => undefined,
        onSaved: () => {
          throw new Error("hook");
        },
        onError,
      });
      autosaver.schedule("a");
      await autosaver.flush();
      expect(autosaver.pending()).toEqual([]);
    });
  });
});
