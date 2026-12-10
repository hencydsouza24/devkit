import { describe, expect, it } from "vitest";
import { resolveDiskChange } from "@/tools/json-editor/store/disk-sync";

describe("resolveDiskChange", () => {
  it("is in-sync when disk still matches the base and there is no draft", () => {
    expect(resolveDiskChange({ baseHash: "a", draftHash: "a", diskHash: "a" })).toBe("in-sync");
  });

  it("is in-sync when a draft exists but disk is unchanged (crash restore)", () => {
    expect(resolveDiskChange({ baseHash: "a", draftHash: "b", diskHash: "a" })).toBe("in-sync");
  });

  it("is a conflict when a draft exists and disk changed", () => {
    expect(resolveDiskChange({ baseHash: "a", draftHash: "b", diskHash: "c" })).toBe("conflict");
  });

  it("reloads silently when there is no draft and disk changed", () => {
    expect(resolveDiskChange({ baseHash: "a", draftHash: "a", diskHash: "c" })).toBe("reload");
  });

  it("is a conflict when the draft already equals the new disk content", () => {
    expect(resolveDiskChange({ baseHash: "a", draftHash: "c", diskHash: "c" })).toBe("conflict");
  });
});
