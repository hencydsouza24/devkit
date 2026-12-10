import { beforeEach, describe, expect, it } from "vitest";
import {
  compactText,
  createTextActions,
  formatText,
  repairText,
  resolveRepair,
  serializeForSave,
  type TextActions,
} from "@/tools/json-editor/actions";
import { createMemoryDocumentRepository } from "@/tools/json-editor/memory-repositories";
import { createAutosaver } from "@/tools/json-editor/store/autosaver";
import {
  createDocumentsStore,
  type DocumentsStore,
} from "@/tools/json-editor/store/documents-store";

const BIG = '{"id":12345678901234567890,"price":1.10,"tiny":1e-7}';

describe("formatText", () => {
  it("indents with two spaces and keeps big numbers and trailing zeros", () => {
    const result = formatText(BIG);
    expect(result).toEqual({
      ok: true,
      text: '{\n  "id": 12345678901234567890,\n  "price": 1.10,\n  "tiny": 1e-7\n}',
    });
  });

  it("returns an error with the position for invalid JSON, never throws", () => {
    const result = formatText('{"a":');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/^Cannot format: invalid JSON at line 1, column \d+/);
  });

  it("returns an error for an empty document", () => {
    expect(formatText("  \n")).toEqual({ ok: false, message: "Nothing to format" });
  });
});

describe("compactText", () => {
  it("minifies and keeps big numbers and trailing zeros", () => {
    expect(compactText('{\n  "id": 12345678901234567890,\n  "price": 1.10\n}')).toEqual({
      ok: true,
      text: '{"id":12345678901234567890,"price":1.10}',
    });
  });

  it("returns an error result for an invalid document instead of throwing", () => {
    const result = compactText("{'a': 1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/^Cannot compact: invalid JSON at line 1/);
  });

  it("returns an error for an empty document", () => {
    expect(compactText("")).toEqual({ ok: false, message: "Nothing to compact" });
  });
});

describe("serializeForSave", () => {
  const compact = '{"id":12345678901234567890,"price":1.10,"list":[1,2]}';

  it("keep re-indents with the detected indent", () => {
    expect(serializeForSave(compact, "keep", 4)).toBe(
      '{\n    "id": 12345678901234567890,\n    "price": 1.10,\n    "list": [\n        1,\n        2\n    ]\n}',
    );
    expect(serializeForSave('{"a":1}', "keep", "\t")).toBe('{\n\t"a": 1\n}');
    expect(serializeForSave('{"a":1}', "keep", 2)).toBe('{\n  "a": 1\n}');
  });

  it("formatted always uses two spaces", () => {
    expect(serializeForSave('{\n    "a": 1\n}', "formatted", 4)).toBe('{\n  "a": 1\n}');
  });

  it("compact minifies and preserves numbers", () => {
    expect(serializeForSave('{\n  "id": 12345678901234567890,\n  "p": 1.10\n}', "compact", 2)).toBe(
      '{"id":12345678901234567890,"p":1.10}',
    );
  });

  it("writes an invalid document unchanged in every format", () => {
    const broken = "{'a': 1, // comment\n";
    for (const format of ["keep", "formatted", "compact"] as const) {
      expect(serializeForSave(broken, format, 2)).toBe(broken);
    }
  });

  it("writes an empty document unchanged", () => {
    expect(serializeForSave("", "keep", 2)).toBe("");
  });

  it("keeps big numbers when formatting", () => {
    expect(serializeForSave(BIG, "formatted", 2)).toContain("12345678901234567890");
    expect(serializeForSave(BIG, "formatted", 2)).toContain("1.10");
  });
});

describe("repairText and resolveRepair", () => {
  it("leaves valid JSON alone", () => {
    expect(repairText('{"a":1}')).toEqual({ kind: "unchanged" });
  });

  it("proposes a repair for broken JSON without touching the original", () => {
    const outcome = repairText("{'a': 1, b: 2,}");
    expect(outcome.kind).toBe("proposal");
    if (outcome.kind !== "proposal") return;
    expect(outcome.original).toBe("{'a': 1, b: 2,}");
    expect(JSON.parse(outcome.repaired)).toEqual({ a: 1, b: 2 });
  });

  it("fails when the text is not recognisable as JSON", () => {
    const outcome = repairText("hello world");
    expect(outcome.kind).toBe("failed");
  });

  it("accept yields the repaired text, revert keeps the original", () => {
    const proposal = { original: "{a:1}", repaired: '{"a":1}' };
    expect(resolveRepair(proposal, "accept")).toBe('{"a":1}');
    expect(resolveRepair(proposal, "revert")).toBe("{a:1}");
  });
});

describe("text actions on a document", () => {
  let store: DocumentsStore;
  let actions: TextActions;
  let id: string;

  beforeEach(async () => {
    const repository = createMemoryDocumentRepository();
    const autosaver = createAutosaver({ save: async () => undefined, delayMs: 60_000 });
    store = createDocumentsStore({ repository, autosaver });
    actions = createTextActions(store);
    id = (await store.getState().openScratch()).id;
  });

  const text = () => store.getState().documents[id]?.text;

  it("formatPanel replaces the text and reports the result", async () => {
    await store.getState().setText(id, BIG);
    expect(await actions.formatPanel(id)).toMatchObject({ ok: true });
    expect(text()).toContain('\n  "id": 12345678901234567890');
  });

  it("compactPanel on an invalid document keeps the text and reports an error", async () => {
    await store.getState().setText(id, "{oops");
    const result = await actions.compactPanel(id);
    expect(result.ok).toBe(false);
    expect(text()).toBe("{oops");
  });

  it("repairPanel proposes without changing the text; applyRepair accepts or reverts", async () => {
    await store.getState().setText(id, "{a:1}");
    const outcome = actions.repairPanel(id);
    expect(outcome.kind).toBe("proposal");
    expect(text()).toBe("{a:1}");
    if (outcome.kind !== "proposal") return;
    await actions.applyRepair(id, outcome, "revert");
    expect(text()).toBe("{a:1}");
    await actions.applyRepair(id, outcome, "accept");
    expect(text()).toBe('{"a":1}');
  });

  it("reports an unknown document", async () => {
    expect(await actions.formatPanel("nope")).toEqual({ ok: false, message: "Document is not open" });
    expect(actions.repairPanel("nope")).toEqual({ kind: "failed", message: "Document is not open" });
  });
});
