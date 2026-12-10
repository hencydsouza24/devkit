import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTrailingTimer, readDebounced } from "@/lib/use-debounced-value";

describe("createTrailingTimer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fires once, a full delay after the last schedule", () => {
    const fire = vi.fn();
    const timer = createTrailingTimer(300, fire);
    timer.schedule();
    vi.advanceTimersByTime(200);
    timer.schedule();
    vi.advanceTimersByTime(299);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it("never fires once cancelled", () => {
    const fire = vi.fn();
    const timer = createTrailingTimer(300, fire);
    timer.schedule();
    timer.cancel();
    vi.advanceTimersByTime(1000);
    expect(fire).not.toHaveBeenCalled();
  });
});

describe("readDebounced", () => {
  const settled = { value: { text: "old" }, resetKey: "a" };

  it("shows the settled value, pending, while a newer value waits", () => {
    const live = { text: "new" };
    expect(readDebounced(settled, live, "a")).toEqual({ value: settled.value, pending: true });
  });

  it("is not pending once the settled value is the live one", () => {
    expect(readDebounced(settled, settled.value, "a")).toEqual({ value: settled.value, pending: false });
  });

  it("shows the live value at once for a new reset key, and is not pending", () => {
    const live = { text: "other document" };
    expect(readDebounced(settled, live, "b")).toEqual({ value: live, pending: false });
  });
});
