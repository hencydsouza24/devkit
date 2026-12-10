import { describe, expect, it } from "vitest";
import { toPercent } from "./progress";

describe("toPercent", () => {
  it("rounds downloaded over total to a whole percent", () => {
    expect(toPercent(1, 3)).toBe(33);
    expect(toPercent(50, 100)).toBe(50);
  });

  it("clamps to 0..100", () => {
    expect(toPercent(-5, 100)).toBe(0);
    expect(toPercent(150, 100)).toBe(100);
  });

  it("returns null when the total size is unknown", () => {
    expect(toPercent(10, undefined)).toBeNull();
    expect(toPercent(10, 0)).toBeNull();
  });
});
