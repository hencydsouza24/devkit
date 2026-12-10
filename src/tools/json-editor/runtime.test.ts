import { describe, expect, it, vi } from "vitest";
import type { DocumentRepository } from "@/lib/storage/documents";
import type { FilesPort } from "@/tools/json-editor/file-actions";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import { createRuntime } from "@/tools/json-editor/runtime";

const files = {} as FilesPort;

describe("createRuntime save health", () => {
  it("flags a failing library save and clears it when saving recovers", async () => {
    const base = createMemoryDocumentRepository();
    const failing = { value: false };
    const documents: DocumentRepository = {
      ...base,
      update: (id, patch) =>
        failing.value ? Promise.reject(new Error("disk full")) : base.update(id, patch),
    };
    const onError = vi.fn();
    const runtime = await createRuntime({
      documents,
      workspaceState: createMemoryWorkspaceStateRepository(),
      recentFiles: createMemoryRecentFilesRepository(),
      files,
      persistent: true,
      autosaveDelayMs: 5,
      onError,
    });
    const id = runtime.tabsStore.getState().layout.tabs[0]!.left.documentId;
    expect(runtime.saveHealth.getState().failing).toEqual([]);

    failing.value = true;
    await runtime.documentsStore.getState().setText(id, "[1]");
    await vi.waitFor(() => expect(runtime.saveHealth.getState().failing).toContain(id));
    expect(onError).toHaveBeenCalled();

    failing.value = false;
    await runtime.autosaver.flush();
    expect(runtime.saveHealth.getState().failing).toEqual([]);
    expect((await base.get(id))?.content).toBe("[1]");
  });
});
