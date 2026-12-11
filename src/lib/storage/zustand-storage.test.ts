import { describe, expect, it } from "vitest";
import { wrapSafeStorage } from "./zustand-storage";

describe("wrapSafeStorage", () => {
  it("swallows storage quota and access exceptions", () => {
    const throwing = wrapSafeStorage({
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    });

    expect(throwing.getItem("k")).toBeNull();
    expect(() => throwing.setItem("k", "v")).not.toThrow();
    expect(() => throwing.removeItem("k")).not.toThrow();
  });

  it("returns null and no-ops when storage is undefined", () => {
    const fallback = wrapSafeStorage(undefined);
    expect(fallback.getItem("k")).toBeNull();
    expect(() => fallback.setItem("k", "v")).not.toThrow();
    expect(() => fallback.removeItem("k")).not.toThrow();
  });
});
