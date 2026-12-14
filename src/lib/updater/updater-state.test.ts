import { describe, expect, it } from "vitest";
import { errorMessage, updaterState } from "./updater-state";

const idle = { status: "idle" } as const;
const silent = { status: "no" } as const;
const answered = { status: "answered" } as const;

describe("updaterState", () => {
  it("says nothing when an automatic check finds nothing", () => {
    expect(updaterState(null, idle, silent, false)).toEqual({ phase: "idle" });
  });

  it("answers a check the user asked for", () => {
    expect(updaterState(null, idle, { status: "checking" }, true)).toEqual({ phase: "checking" });
    expect(updaterState(null, idle, answered, false)).toEqual({ phase: "current" });
    expect(updaterState("2.0.0", idle, answered, false)).toEqual({ phase: "available", version: "2.0.0" });
    expect(updaterState(null, idle, { status: "failed", message: "offline" }, false)).toEqual({
      phase: "check-failed",
      message: "offline",
    });
  });

  it("keeps showing an install under way, whatever a check does", () => {
    const downloading = { status: "downloading", percent: 40 } as const;
    expect(updaterState("2.0.0", downloading, { status: "checking" }, true).phase).toBe("downloading");
  });

  it("keeps the text of a string rejection", () => {
    expect(errorMessage("signature mismatch")).toBe("signature mismatch");
  });
});
