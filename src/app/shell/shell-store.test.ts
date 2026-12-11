import { beforeEach, describe, expect, it } from "vitest";
import { useShellStore } from "./shell-store";

describe("useShellStore", () => {
  beforeEach(() => {
    useShellStore.setState({ activeId: null, railCollapsed: false });
  });

  it("toggles and sets railCollapsed", () => {
    expect(useShellStore.getState().railCollapsed).toBe(false);
    useShellStore.getState().toggleRail();
    expect(useShellStore.getState().railCollapsed).toBe(true);
    useShellStore.getState().toggleRail();
    expect(useShellStore.getState().railCollapsed).toBe(false);
    useShellStore.getState().setRailCollapsed(true);
    expect(useShellStore.getState().railCollapsed).toBe(true);
  });
});
