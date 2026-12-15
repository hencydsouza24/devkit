import { describe, expect, it, vi } from "vitest";
import { createAutosaver } from "./autosave";

const note = (id: string, content: string) => ({ id, name: id, content });

describe("createAutosaver", () => {
  it("writes only the latest edit, and does not lose another note's", async () => {
    const write = vi.fn(async () => {});
    const saver = createAutosaver(write, 10_000, () => {});
    saver.change(note("a", "1"));
    saver.change(note("a", "2"));
    saver.change(note("b", "3"));
    await saver.flush();
    expect(write.mock.calls).toEqual([[note("a", "2")], [note("b", "3")]]);
  });

  it("retries a failed write and drops a discarded one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const write = vi.fn().mockRejectedValueOnce(new Error("disk full")).mockResolvedValue(undefined);
    const statuses: string[] = [];
    const saver = createAutosaver(write, 10_000, (status) => statuses.push(status));
    saver.change(note("a", "1"));
    await expect(saver.flush()).rejects.toThrow("disk full");
    await saver.flush();
    expect(write).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["saving", "failed", "saved"]);
    saver.change(note("a", "2"));
    await saver.discard("a");
    await saver.flush();
    expect(write).toHaveBeenCalledTimes(2);
  });
});
