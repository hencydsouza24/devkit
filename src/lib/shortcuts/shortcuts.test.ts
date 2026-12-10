import { describe, expect, it } from "vitest";
import { formatShortcut, matchShortcut } from "@/lib/shortcuts/shortcuts";

function keyEvent(
  key: string,
  mods: { meta?: boolean; ctrl?: boolean; alt?: boolean; shift?: boolean } = {},
) {
  return {
    key,
    metaKey: mods.meta ?? false,
    ctrlKey: mods.ctrl ?? false,
    altKey: mods.alt ?? false,
    shiftKey: mods.shift ?? false,
  };
}

describe("matchShortcut", () => {
  it("maps Mod to Meta on macOS and Ctrl on other platforms", () => {
    expect(matchShortcut(keyEvent("s", { meta: true }), "Mod+S", true)).toBe(true);
    expect(matchShortcut(keyEvent("s", { ctrl: true }), "Mod+S", true)).toBe(false);
    expect(matchShortcut(keyEvent("s", { ctrl: true }), "Mod+S", false)).toBe(true);
    expect(matchShortcut(keyEvent("s", { meta: true }), "Mod+S", false)).toBe(false);
  });

  it("matches modifiers exactly without allowing extra or missing modifiers", () => {
    expect(matchShortcut(keyEvent("s", { meta: true, shift: true }), "Mod+S", true)).toBe(false);
    expect(matchShortcut(keyEvent("s", { meta: true }), "Mod+Shift+S", true)).toBe(false);
    expect(matchShortcut(keyEvent("s", { meta: true, shift: true }), "Mod+Shift+S", true)).toBe(true);
    expect(matchShortcut(keyEvent("s", { meta: true, alt: true }), "Mod+S", true)).toBe(false);
  });

  it("matches letter keys case-insensitively", () => {
    expect(matchShortcut(keyEvent("S", { meta: true, shift: true }), "Mod+Shift+S", true)).toBe(true);
    expect(matchShortcut(keyEvent("d", { meta: true }), "Mod+D", true)).toBe(true);
  });

  it("matches arrow and number keys", () => {
    expect(matchShortcut(keyEvent("ArrowDown", { alt: true }), "Alt+ArrowDown", true)).toBe(true);
    expect(matchShortcut(keyEvent("ArrowUp", { alt: true }), "Alt+ArrowUp", false)).toBe(true);
    expect(matchShortcut(keyEvent("1", { meta: true }), "Mod+1", true)).toBe(true);
    expect(matchShortcut(keyEvent("2", { ctrl: true }), "Mod+2", false)).toBe(true);
  });

  it("returns false for empty or unknown modifier combos", () => {
    expect(matchShortcut(keyEvent("s"), "", true)).toBe(false);
    expect(matchShortcut(keyEvent("s", { meta: true }), "Hyper+S", true)).toBe(false);
  });
});

describe("formatShortcut", () => {
  it("formats combos cleanly for macOS and non-macOS", () => {
    expect(formatShortcut("Mod+Shift+S", true)).toBe("⌘⇧S");
    expect(formatShortcut("Alt+ArrowDown", true)).toBe("⌥↓");
    expect(formatShortcut("Mod+Shift+S", false)).toBe("Ctrl+Shift+S");
    expect(formatShortcut("Alt+ArrowUp", false)).toBe("Alt+↑");
  });
});
