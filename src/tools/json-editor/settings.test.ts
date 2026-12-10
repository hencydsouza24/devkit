import { describe, expect, it, vi } from "vitest";
import { createMemoryWorkspaceStateRepository } from "@/tools/json-editor/memory-repositories";
import {
  SAVE_FORMAT_KEY,
  createSettingsStore,
  parseSaveFormat,
} from "@/tools/json-editor/settings";

describe("parseSaveFormat", () => {
  it("accepts the three formats and defaults everything else to keep", () => {
    expect(parseSaveFormat("keep")).toBe("keep");
    expect(parseSaveFormat("formatted")).toBe("formatted");
    expect(parseSaveFormat("compact")).toBe("compact");
    expect(parseSaveFormat(null)).toBe("keep");
    expect(parseSaveFormat("pretty")).toBe("keep");
  });
});

describe("settings store", () => {
  it("loads the saved format", async () => {
    const state = createMemoryWorkspaceStateRepository();
    await state.set(SAVE_FORMAT_KEY, "compact");
    const store = await createSettingsStore(state);
    expect(store.getState().saveFormat).toBe("compact");
  });

  it("defaults to keep and persists a change", async () => {
    const state = createMemoryWorkspaceStateRepository();
    const store = await createSettingsStore(state);
    expect(store.getState().saveFormat).toBe("keep");
    store.getState().setSaveFormat("formatted");
    expect(store.getState().saveFormat).toBe("formatted");
    await vi.waitFor(async () => expect(await state.get(SAVE_FORMAT_KEY)).toBe("formatted"));
  });

  it("keeps the in-memory value and reports when persisting fails", async () => {
    const state = createMemoryWorkspaceStateRepository();
    const failing = { get: state.get, set: () => Promise.reject(new Error("db down")) };
    const onError = vi.fn();
    const store = await createSettingsStore(failing, onError);
    store.getState().setSaveFormat("compact");
    expect(store.getState().saveFormat).toBe("compact");
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
  });

  it("falls back to keep when reading the setting fails", async () => {
    const store = await createSettingsStore({
      get: () => Promise.reject(new Error("db down")),
      set: () => Promise.resolve(),
    });
    expect(store.getState().saveFormat).toBe("keep");
  });
});
