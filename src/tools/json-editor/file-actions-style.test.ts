import { beforeEach, describe, expect, it } from "vitest";
import {
  setup,
  type Harness,
} from "@/tools/json-editor/file-actions-support";
import { sha256Hex } from "@/tools/json-editor/logic/content";

let h: Harness;
beforeEach(async () => {
  h = await setup({
    "/data/orders.json": '{\n    "id": 12345678901234567890,\n    "price": 1.10\n}',
  });
});

const firstTab = () => h.tabsStore.getState().layout.tabs[0]!;
const panel = () => ({ tabId: firstTab().id, side: "left" as const });
const doc = (id: string) => h.documentsStore.getState().documents[id]!;

async function openOrders(): Promise<string> {
  await h.actions.openFileInPanel(panel(), "/data/orders.json");
  return firstTab().left.documentId;
}

describe("saving keeps how the file was written", () => {
  it("writes an unchanged file back byte for byte: CRLF, tab indent and trailing newline", async () => {
    const original = '{\r\n\t"id": 12345678901234567890,\r\n\t"p": 1.10\r\n}\r\n';
    h.disk["/data/crlf.json"] = original;
    await h.actions.openFileInPanel(panel(), "/data/crlf.json");
    const id = firstTab().left.documentId;
    expect(h.actions.saveStyles.getState().styles[id]).toMatchObject({
      indent: "\t",
      eol: "\r\n",
      trailingNewline: true,
    });
    await h.actions.saveDocument(id, { as: false });
    expect(h.disk["/data/crlf.json"]).toBe(original);
    expect(doc(id).dirty).toBe(false);
  });

  it("keeps a minified file minified and re-applies the style to edits", async () => {
    h.disk["/data/min.json"] = '{"a":1}';
    await h.actions.openFileInPanel(panel(), "/data/min.json");
    const id = firstTab().left.documentId;
    await h.documentsStore.getState().setText(id, '{\n  "a": 1,\n  "b": 2\n}');
    await h.actions.saveDocument(id, { as: false });
    expect(h.disk["/data/min.json"]).toBe('{"a":1,"b":2}');
    expect(doc(id).dirty).toBe(false);
  });

  it("writes the BOM back when the file had one, and hashes the text without it", async () => {
    h.disk["/data/bom.json"] = '{\n  "a": 1\n}\n';
    h.boms.add("/data/bom.json");
    await h.actions.openFileInPanel(panel(), "/data/bom.json");
    const id = firstTab().left.documentId;
    await h.documentsStore.getState().setText(id, '{"a":2}');
    await h.actions.saveDocument(id, { as: false });
    expect(h.files.saveFile).toHaveBeenCalledWith("/data/bom.json", '{\n  "a": 2\n}\n', { bom: true });
    expect(doc(id).baseHash).toBe(await sha256Hex('{\n  "a": 2\n}\n'));
    expect(doc(id).dirty).toBe(false);
  });

  it("does not add a BOM to a file that had none", async () => {
    const id = await openOrders();
    await h.actions.saveDocument(id, { as: false });
    expect(h.files.saveFile).toHaveBeenCalledWith("/data/orders.json", expect.any(String), { bom: false });
  });

  it("keeps the recorded style after a save in another format", async () => {
    const id = await openOrders();
    h.format.current = "compact";
    await h.actions.saveDocument(id, { as: false });
    expect(h.actions.saveStyles.getState().styles[id]).toMatchObject({ indent: null });
    h.format.current = "keep";
    await h.documentsStore.getState().setText(id, '{"x":[1]}');
    await h.actions.saveDocument(id, { as: false });
    expect(h.disk["/data/orders.json"]).toBe('{"x":[1]}');
  });
});
