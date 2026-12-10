import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SAVE_STYLE, detectSaveStyle, type SaveStyle } from "@/lib/files/format-policy";
import {
  compactText,
  effectiveSaveStyle,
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
  const style = (overrides: Partial<SaveStyle> = {}): SaveStyle => ({
    ...DEFAULT_SAVE_STYLE,
    ...overrides,
  });
  const roundTrip = (text: string, hadBom = false) =>
    serializeForSave(text, "keep", detectSaveStyle(text, hadBom));

  it("keep writes an unchanged indented file back byte for byte, trailing newline included", () => {
    const text = '{\n    "id": 12345678901234567890,\n    "p": 1.10,\n    "list": [\n        1,\n        2\n    ]\n}\n';
    expect(roundTrip(text)).toBe(text);
    const noNewline = text.trimEnd();
    expect(roundTrip(noNewline)).toBe(noNewline);
  });

  it("keep keeps CRLF line endings", () => {
    const text = '{\r\n  "a": [\r\n    1\r\n  ]\r\n}\r\n';
    expect(roundTrip(text)).toBe(text);
  });

  it("keep keeps a minified file minified", () => {
    expect(roundTrip('{"a":1,"b":[1,2]}')).toBe('{"a":1,"b":[1,2]}');
    expect(roundTrip('{"a":1}\n')).toBe('{"a":1}\n');
  });

  it("keep keeps tab and 3-space indents", () => {
    const tabbed = '{\n\t"a": {\n\t\t"b": 1\n\t}\n}\n';
    expect(roundTrip(tabbed)).toBe(tabbed);
    const three = '{\n   "a": [\n      1\n   ]\n}\n';
    expect(roundTrip(three)).toBe(three);
  });

  it("keep applies the file's style to edited text", () => {
    expect(serializeForSave('{"a":[1]}', "keep", style({ indent: "\t", eol: "\r\n" }))).toBe(
      '{\r\n\t"a": [\r\n\t\t1\r\n\t]\r\n}\r\n',
    );
  });

  it("keep falls back to two spaces, LF and a trailing newline without a style", () => {
    expect(serializeForSave('{"a":1}', "keep")).toBe('{\n  "a": 1\n}\n');
  });

  it("formatted is two spaces and LF, keeping the trailing newline choice", () => {
    expect(serializeForSave('{\n    "a": 1\n}', "formatted", style({ indent: 4, trailingNewline: false }))).toBe(
      '{\n  "a": 1\n}',
    );
    expect(serializeForSave('{"a":1}', "formatted", style({ eol: "\r\n" }))).toBe('{\n  "a": 1\n}\n');
  });

  it("compact minifies", () => {
    expect(
      serializeForSave('{\n  "id": 12345678901234567890,\n  "p": 1.10\n}', "compact", style({ trailingNewline: false })),
    ).toBe('{"id":12345678901234567890,"p":1.10}');
  });

  it("preserves big numbers and trailing zeros in every format", () => {
    for (const format of ["keep", "formatted", "compact"] as const) {
      const out = serializeForSave(BIG, format);
      expect(out).toContain("12345678901234567890");
      expect(out).toContain("1.10");
      expect(out).toContain("1e-7");
    }
  });

  it("writes an invalid document unchanged in every format and style", () => {
    const broken = "{'a': 1, // comment\n";
    for (const format of ["keep", "formatted", "compact"] as const) {
      expect(serializeForSave(broken, format, style({ eol: "\r\n", indent: null }))).toBe(broken);
    }
  });

  it("writes an empty document unchanged", () => {
    expect(serializeForSave("", "keep", style())).toBe("");
  });

  it("does not touch line breaks that live inside strings", () => {
    expect(serializeForSave('{"a":"x\\ny"}', "keep", style({ eol: "\r\n" }))).toBe(
      '{\r\n  "a": "x\\ny"\r\n}\r\n',
    );
  });
});

describe("effectiveSaveStyle", () => {
  const known: SaveStyle = { indent: 4, eol: "\r\n", trailingNewline: false, hadBom: true };

  it("prefers the recorded style", () => {
    expect(effectiveSaveStyle(known, { kind: "file", text: "{}" })).toBe(known);
  });

  it("reads a restored file document from its text", () => {
    expect(effectiveSaveStyle(undefined, { kind: "file", text: '{\n\t"a": 1\n}\n' })).toMatchObject({
      indent: "\t",
      trailingNewline: true,
    });
  });

  it("uses two spaces and LF for scratch and library documents", () => {
    expect(effectiveSaveStyle(undefined, { kind: "scratch", text: '{\n    "a": 1\n}' })).toBe(DEFAULT_SAVE_STYLE);
    expect(effectiveSaveStyle(undefined, { kind: "library", text: "{}" })).toBe(DEFAULT_SAVE_STYLE);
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
