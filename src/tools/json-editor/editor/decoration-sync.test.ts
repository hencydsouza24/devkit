import { describe, expect, it, vi } from "vitest";
import { syncDecorations, type DecorationTarget } from "@/tools/json-editor/editor/decoration-sync";

type ClassName = (path: (string | number)[]) => string | undefined;

function target(options: { draws: boolean; isTree?: boolean; isCurrent?: boolean }) {
  let onClassName: ClassName | undefined;
  const settle = vi.fn(async () => {
    if (options.draws) onClassName?.([]);
  });
  const rebuild = vi.fn(async () => {});
  const value: DecorationTarget = {
    isTree: () => options.isTree ?? true,
    isCurrent: () => options.isCurrent ?? true,
    setClassName: (fn) => {
      onClassName = fn;
    },
    settle,
    rebuild,
  };
  return { value, settle, rebuild };
}

describe("syncDecorations", () => {
  it("leaves a tree alone once it has drawn with the new function", async () => {
    const t = target({ draws: true });
    await syncDecorations(t.value, () => "diff-added");
    expect(t.rebuild).not.toHaveBeenCalled();
  });

  it("rebuilds a tree that ignored the update", async () => {
    const t = target({ draws: false });
    await syncDecorations(t.value, () => "diff-added");
    expect(t.rebuild).toHaveBeenCalledTimes(1);
  });

  it("does not wait for or rebuild a text-mode view", async () => {
    const t = target({ draws: false, isTree: false });
    await syncDecorations(t.value, () => undefined);
    expect(t.settle).not.toHaveBeenCalled();
    expect(t.rebuild).not.toHaveBeenCalled();
  });

  it("does not rebuild an instance that was replaced meanwhile", async () => {
    const t = target({ draws: false, isCurrent: false });
    await syncDecorations(t.value, () => undefined);
    expect(t.rebuild).not.toHaveBeenCalled();
  });

  it("passes string paths to the class function", async () => {
    const classFor = vi.fn(() => "diff-changed");
    let seen: string | undefined;
    const t = target({ draws: false });
    t.value.setClassName = (fn) => {
      seen = fn([0, "a"]);
    };
    await syncDecorations(t.value, classFor);
    expect(classFor).toHaveBeenCalledWith(["0", "a"]);
    expect(seen).toBe("diff-changed");
  });
});
