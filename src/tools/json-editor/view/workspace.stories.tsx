import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, use, useState } from "react";
import { expect, screen, waitFor } from "storybook/test";
import { useStore } from "zustand";
import preview from "../../../../.storybook/preview";
import { StatusStrip } from "@/app/shell/status-strip";
import { useStatusStore } from "@/app/shell/status-store";
import { FileError } from "@/lib/files/files";
import type { JsonEditorProps } from "@/tools/json-editor/editor/json-editor";
import type { FilesPort } from "@/tools/json-editor/file-actions";
import { SIZE_LIMITS, sha256Hex } from "@/tools/json-editor/logic/content";
import {
  createMemoryDocumentRepository,
  createMemoryRecentFilesRepository,
  createMemoryWorkspaceStateRepository,
} from "@/tools/json-editor/memory-repositories";
import { createRuntime, type WorkspaceRuntime } from "@/tools/json-editor/runtime";
import { Workspace } from "./workspace";

/** A textarea with the engine's props, so these stories never load the real engine. */
function FakeEditor({ text, mode, ariaLabel, readOnly, onTextChange }: JsonEditorProps) {
  const large = text.length > 100_000;
  return (
    <textarea
      aria-label={ariaLabel}
      data-mode={mode}
      readOnly={readOnly || large}
      value={large ? `(${text.length} characters)` : text}
      onChange={(event) => onTextChange(event.target.value)}
      className="h-full w-full resize-none bg-panel p-3 font-mono text-sm text-ink"
    />
  );
}

type Disk = Record<string, string>;

let dropHandler: ((paths: string[]) => void) | undefined;

function fakeFiles(disk: Disk, overrides: Partial<FilesPort> = {}): FilesPort {
  return {
    pickFileToOpen: async () => null,
    pickFileToSave: async () => null,
    loadFile: async (path) => {
      const text = disk[path];
      if (text === undefined) {
        throw new FileError("unreadable", new Error("No such file or directory (os error 2)"));
      }
      return { path, text, hash: await sha256Hex(text), hadBom: false };
    },
    saveFile: async (path, text) => {
      disk[path] = text;
      return sha256Hex(text);
    },
    fileHash: async (path) => (disk[path] === undefined ? null : sha256Hex(disk[path])),
    onFilesDropped: async (handler) => {
      dropHandler = handler;
      return () => {
        dropHandler = undefined;
      };
    },
    ...overrides,
  };
}

interface HarnessProps {
  persistent?: boolean;
  disk?: Disk;
  recent?: string[];
  setup?: (runtime: WorkspaceRuntime) => Promise<void>;
}

async function createStoryRuntime({
  persistent = true,
  disk = {},
  recent = [],
  setup,
}: HarnessProps): Promise<WorkspaceRuntime> {
  const recentFiles = createMemoryRecentFilesRepository();
  for (const path of recent) await recentFiles.add(path);
  const runtime = await createRuntime({
    documents: createMemoryDocumentRepository(),
    workspaceState: createMemoryWorkspaceStateRepository(),
    recentFiles,
    files: fakeFiles(disk),
    persistent,
  });
  await setup?.(runtime);
  return runtime;
}

function Loaded({ loading }: { loading: Promise<WorkspaceRuntime> }) {
  const runtime = use(loading);
  const items = useStore(useStatusStore, (state) => state.items);
  return (
    <>
      <Workspace runtime={runtime} editor={FakeEditor} />
      <StatusStrip items={items} />
    </>
  );
}

function Harness(props: HarnessProps) {
  const [loading] = useState(() => createStoryRuntime(props));
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={<p>Loading</p>}>
        <Loaded loading={loading} />
      </Suspense>
    </QueryClientProvider>
  );
}

const meta = preview.meta({
  component: Harness,
  decorators: [
    (Story) => (
      <div className="flex h-[40rem] w-[72rem] flex-col">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    useStatusStore.setState({ items: [] });
    dropHandler = undefined;
  },
});

const LEFT = "Left JSON editor";

export const FirstDocumentIsUntitled1 = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("tab", { name: "Untitled 1" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Untitled 1" })).toBeVisible();
    await expect(canvas.getByRole("tabpanel", { name: "Untitled 1" })).toBeVisible();
    await expect(canvas.queryByRole("textbox", { name: "Right JSON editor" })).not.toBeInTheDocument();
    await expect(await canvas.findByText("Empty document")).toBeVisible();
  },
});

export const TypingUpdatesTheStatus = meta.story({
  play: async ({ canvas, userEvent }) => {
    const editor = await canvas.findByRole("textbox", { name: LEFT });
    await userEvent.click(editor);
    await userEvent.paste('{"a":');
    await expect(await canvas.findByText(/^Invalid JSON at line 1, column \d+$/)).toBeVisible();
    await userEvent.paste("1}");
    await expect(await canvas.findByText("Valid JSON")).toBeVisible();
    await expect(canvas.getByText("7 B")).toBeVisible();
  },
});

export const DuplicateKeysWarn = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("textbox", { name: LEFT }));
    await userEvent.paste('{"a":1,"a":2}');
    await expect(await canvas.findByText("Duplicate keys: last value wins (a)")).toBeVisible();
    await expect(canvas.getByText("Valid JSON")).toBeVisible();
  },
});

export const NewAndCloseTabs = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole("tab", { name: "Untitled 1" });
    await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
    await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
    await expect(await canvas.findByRole("tab", { name: "Untitled 3" })).toBeVisible();
    await expect(canvas.getAllByRole("tab")).toHaveLength(3);

    const middle = canvas.getByRole("tab", { name: "Untitled 2" });
    await userEvent.click(middle);
    await expect(middle).toHaveAttribute("aria-selected", "true");
    middle.focus();
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(canvas.queryByRole("tab", { name: "Untitled 2" })).not.toBeInTheDocument());
    await expect(canvas.getAllByRole("tab")).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe(canvas.getByRole("tab", { selected: true })));
  },
});

export const ClosingTheLastTabOpensAFreshOne = meta.story({
  play: async ({ canvas, userEvent }) => {
    const only = await canvas.findByRole("tab", { name: "Untitled 1" });
    only.focus();
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(canvas.getAllByRole("tab")).toHaveLength(1));
    // Untitled 1 is still in the library, so the fresh scratch document is Untitled 2.
    await waitFor(() => expect(canvas.getByRole("tab")).toHaveAccessibleName("Untitled 2"));
    await expect(await canvas.findByRole("textbox", { name: LEFT })).toHaveValue("");
  },
});

export const ModeSwitch = meta.story({
  play: async ({ canvas, userEvent }) => {
    const editor = await canvas.findByRole("textbox", { name: LEFT });
    await expect(editor).toHaveAttribute("data-mode", "text");
    await userEvent.click(canvas.getByRole("radio", { name: "Tree" }));
    await waitFor(() => expect(canvas.getByRole("textbox", { name: LEFT })).toHaveAttribute("data-mode", "tree"));
    await userEvent.click(canvas.getByRole("radio", { name: "Text" }));
    await waitFor(() => expect(canvas.getByRole("textbox", { name: LEFT })).toHaveAttribute("data-mode", "text"));
  },
});

export const SplitShowsASecondPanel = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("switch", { name: "Split view" }));
    const right = await canvas.findByRole("textbox", { name: "Right JSON editor" });
    await userEvent.click(right);
    await userEvent.paste("[1,2");
    await expect(await canvas.findByText(/^Invalid JSON/)).toBeVisible();
    await userEvent.click(canvas.getByRole("textbox", { name: LEFT }));
    await expect(await canvas.findByText("Empty document")).toBeVisible();
    await userEvent.click(canvas.getByRole("switch", { name: "Split view" }));
    await waitFor(() =>
      expect(canvas.queryByRole("textbox", { name: "Right JSON editor" })).not.toBeInTheDocument(),
    );
  },
});

export const FormatCompactAndErrors = meta.story({
  play: async ({ canvas, userEvent }) => {
    const editor = await canvas.findByRole("textbox", { name: LEFT });
    await userEvent.click(editor);
    await userEvent.paste('{"id":12345678901234567890,"p":1.10}');
    await userEvent.click(canvas.getByRole("button", { name: "Format" }));
    await waitFor(() => expect(editor).toHaveValue('{\n  "id": 12345678901234567890,\n  "p": 1.10\n}'));
    await userEvent.click(canvas.getByRole("button", { name: "Compact" }));
    await waitFor(() => expect(editor).toHaveValue('{"id":12345678901234567890,"p":1.10}'));
    await userEvent.click(editor);
    await userEvent.paste("{");
    await userEvent.click(canvas.getByRole("button", { name: "Compact" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/Cannot compact: invalid JSON at line 1/);
  },
});

export const RepairAcceptOrRevert = meta.story({
  play: async ({ canvas, userEvent }) => {
    const editor = await canvas.findByRole("textbox", { name: LEFT });
    await userEvent.click(editor);
    await userEvent.paste("{a: 1,}");
    await userEvent.click(canvas.getByRole("button", { name: "Repair" }));
    await expect(await canvas.findByText(/Repaired version shown/)).toBeVisible();
    await expect(editor).toHaveValue('{"a": 1}');
    await expect(editor).toHaveAttribute("readonly");
    await expect(canvas.getByRole("button", { name: "Format" })).toBeDisabled();

    await userEvent.click(canvas.getByRole("button", { name: "Revert" }));
    await waitFor(() => expect(editor).toHaveValue("{a: 1,}"));
    await expect(canvas.queryByText(/Repaired version shown/)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Repair" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Accept repair" }));
    await waitFor(() => expect(editor).toHaveValue('{"a": 1}'));
    await expect(await canvas.findByText("Valid JSON")).toBeVisible();
  },
});

export const LibraryUnavailable = meta.story({
  args: { persistent: false },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Library unavailable, working in memory")).toBeVisible();
    await expect(canvas.getByRole("tab", { name: "Untitled 1" })).toBeVisible();
  },
});

export const TooLargeToStore = meta.story({
  args: {
    setup: async (runtime) => {
      const id = runtime.tabsStore.getState().layout.tabs[0]!.left.documentId;
      await runtime.documentsStore.getState().setText(id, "1".repeat(SIZE_LIMITS.autosaveBytes + 1));
    },
  },
  play: async ({ canvas, userEvent }) => {
    const notice = "Too large to store in the library: kept in this session only";
    await waitFor(() => expect(canvas.getAllByText(notice)).toHaveLength(2));
    const tab = canvas.getByRole("tab", { name: "Untitled 1" });
    tab.focus();
    await userEvent.keyboard("{Delete}");
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("Closing discards this text");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await expect(canvas.getByRole("tab", { name: "Untitled 1" })).toBeVisible();

    canvas.getByRole("tab", { name: "Untitled 1" }).focus();
    await userEvent.keyboard("{Delete}");
    await userEvent.click(await screen.findByRole("button", { name: "Close anyway" }));
    await waitFor(() => expect(canvas.getByRole("tab", { name: "Untitled 2" })).toBeVisible());
    await waitFor(() => expect(canvas.queryByText(notice)).not.toBeInTheDocument());
  },
});

export const OpensRecentFiles = meta.story({
  args: {
    disk: { "/data/ok.json": '{"from":"disk"}' },
    recent: ["/data/gone.json", "/data/ok.json"],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Recent files" }));
    await expect(await screen.findByRole("menuitem", { name: /gone\.json/ })).toBeVisible();
    await userEvent.click(screen.getByRole("menuitem", { name: /gone\.json/ }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "“gone.json” no longer exists. Removed from recent files.",
    );

    await userEvent.click(canvas.getByRole("button", { name: "Recent files" }));
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: /gone\.json/ })).not.toBeInTheDocument());
    await userEvent.click(await screen.findByRole("menuitem", { name: /ok\.json/ }));
    await waitFor(() => expect(canvas.getByRole("textbox", { name: LEFT })).toHaveValue('{"from":"disk"}'));
    await expect(await canvas.findByText("Saved to file")).toBeVisible();
    await expect(canvas.getByRole("tab", { name: "ok.json" })).toBeVisible();
  },
});

export const SaveAsksBeforeOverwriting = meta.story({
  args: {
    disk: { "/data/ok.json": '{"from":"disk"}' },
    recent: ["/data/ok.json"],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Recent files" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /ok\.json/ }));
    const editor = await canvas.findByRole("textbox", { name: LEFT });
    await waitFor(() => expect(editor).toHaveValue('{"from":"disk"}'));
    await userEvent.click(editor);
    await userEvent.paste(" ");
    await expect(await canvas.findByText("Unsaved changes to file")).toBeVisible();

    args.disk!["/data/ok.json"] = '{"from":"elsewhere"}';
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await screen.findByRole("alertdialog")).toHaveTextContent("File changed on disk");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await expect(args.disk!["/data/ok.json"]).toBe('{"from":"elsewhere"}');

    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await userEvent.click(await screen.findByRole("button", { name: "Overwrite" }));
    await expect(await canvas.findByText("Saved to file")).toBeVisible();
    await expect(args.disk!["/data/ok.json"]).toContain('"from"');
    await expect(args.disk!["/data/ok.json"]).not.toContain("elsewhere");
  },
});

export const DroppedFilesOpen = meta.story({
  args: { disk: { "/data/a.json": "[1]", "/data/b.json": "[2]" } },
  play: async ({ canvas }) => {
    await canvas.findByRole("tab", { name: "Untitled 1" });
    await waitFor(() => expect(dropHandler).toBeDefined());
    dropHandler?.(["/data/a.json", "/data/b.json"]);
    await expect(await canvas.findByRole("tab", { name: "a.json" })).toBeVisible();
    await expect(await canvas.findByRole("tab", { name: "b.json" })).toBeVisible();
    await expect(canvas.queryByRole("tab", { name: "Untitled 1" })).not.toBeInTheDocument();
  },
});

export const LibrarySidebar = meta.story({
  args: {
    setup: async (runtime) => {
      await runtime.library.create({ name: "Config", content: '{"debug":true}', kind: "library" });
    },
  },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole("tab", { name: "Untitled 1" });
    await userEvent.click(canvas.getByRole("button", { name: "Library" }));
    const library = await canvas.findByRole("complementary", { name: "Library" });
    await expect(await canvas.findByRole("button", { name: "Open Config" })).toBeVisible();

    await userEvent.type(canvas.getByRole("searchbox", { name: "Search documents" }), "  CON ");
    await expect(canvas.queryByRole("button", { name: "Open Untitled 1" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Open Config" })).toBeVisible();
    await userEvent.clear(canvas.getByRole("searchbox", { name: "Search documents" }));

    await userEvent.click(canvas.getByRole("button", { name: "Open Config" }));
    await waitFor(() => expect(canvas.getByRole("textbox", { name: LEFT })).toHaveValue('{"debug":true}'));
    await expect(canvas.getByRole("tab", { name: "Config" })).toBeVisible();
    await waitFor(() => expect(library).not.toHaveTextContent("Untitled 1"));

    await userEvent.click(canvas.getByRole("button", { name: "Rename Config" }));
    await userEvent.keyboard("Settings{Enter}");
    await expect(await canvas.findByRole("tab", { name: "Settings" })).toBeVisible();
    await expect(await canvas.findByRole("button", { name: "Open Settings" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Delete Settings" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(canvas.queryByRole("button", { name: "Open Settings" })).not.toBeInTheDocument());
    await expect(await canvas.findByRole("tab", { name: /Untitled/ })).toBeVisible();
  },
});
