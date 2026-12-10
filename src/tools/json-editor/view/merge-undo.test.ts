import { describe, expect, it } from "vitest";
import {
  MAX_MERGE_UNDO,
  STALE_UNDO_MESSAGE,
  planUndo,
  pushMergeUndo,
  type MergeUndoEntry,
} from "@/tools/json-editor/view/merge-undo";

const entry = (n: number, side: "left" | "right" = "right"): MergeUndoEntry => ({
  documentId: `doc-${side}`,
  side,
  previousText: `before ${n}`,
  writtenText: `after ${n}`,
});

describe("pushMergeUndo", () => {
  it("puts the newest merge first", () => {
    const stack = pushMergeUndo(pushMergeUndo([], entry(1)), entry(2));
    expect(stack.map((item) => item.previousText)).toEqual(["before 2", "before 1"]);
  });

  it("keeps the last 10 merges and drops the oldest", () => {
    let stack: MergeUndoEntry[] = [];
    for (let n = 1; n <= MAX_MERGE_UNDO + 3; n++) stack = pushMergeUndo(stack, entry(n));
    expect(stack).toHaveLength(MAX_MERGE_UNDO);
    expect(stack[0]?.previousText).toBe(`before ${MAX_MERGE_UNDO + 3}`);
    expect(stack[MAX_MERGE_UNDO - 1]?.previousText).toBe("before 4");
  });

  it("does not change the stack it was given", () => {
    const stack = pushMergeUndo([], entry(1));
    pushMergeUndo(stack, entry(2));
    expect(stack).toHaveLength(1);
  });
});

describe("planUndo", () => {
  it("restores the newest merge when the destination still holds what the merge wrote", () => {
    const stack = pushMergeUndo(pushMergeUndo([], entry(1)), entry(2));
    const plan = planUndo(stack, () => "after 2");
    expect(plan).toEqual({ ok: true, entry: entry(2), rest: [entry(1)] });
  });

  it("refuses when the destination changed since, dropping only that entry", () => {
    const stack = pushMergeUndo(pushMergeUndo([], entry(1)), entry(2));
    const plan = planUndo(stack, () => "edited later");
    expect(plan).toEqual({ ok: false, message: STALE_UNDO_MESSAGE, rest: [entry(1)] });
    expect(STALE_UNDO_MESSAGE).toBe("The text changed after the merge; nothing was restored");
  });

  it("refuses when the document is gone", () => {
    const plan = planUndo([entry(1)], () => undefined);
    expect(plan).toEqual({ ok: false, message: STALE_UNDO_MESSAGE, rest: [] });
  });

  it("has nothing to undo on an empty stack", () => {
    expect(planUndo([], () => "x")).toEqual({ ok: false, message: "There is no merge to undo", rest: [] });
  });

  it("looks up each entry's own document", () => {
    const stack = pushMergeUndo(pushMergeUndo([], entry(1, "left")), entry(2, "right"));
    const texts: Record<string, string> = { "doc-right": "after 2", "doc-left": "after 1" };
    const first = planUndo(stack, (id) => texts[id]);
    expect(first?.ok).toBe(true);
    const second = planUndo(first?.ok ? first.rest : [], (id) => texts[id]);
    expect(second).toMatchObject({ ok: true, entry: entry(1, "left"), rest: [] });
  });
});
