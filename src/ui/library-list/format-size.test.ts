import { describe, expect, it } from "vitest";
import { formatSize } from "@/ui/library-list/format-size";

describe("formatSize", () => {
  it("shows bytes below one kilobyte", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(999)).toBe("999 B");
  });

  it("scales to KB and MB with one decimal", () => {
    expect(formatSize(1000)).toBe("1.0 KB");
    expect(formatSize(1536)).toBe("1.5 KB");
    expect(formatSize(2_500_000)).toBe("2.5 MB");
  });

  it("treats invalid sizes as zero", () => {
    expect(formatSize(-5)).toBe("0 B");
    expect(formatSize(Number.NaN)).toBe("0 B");
  });
});
