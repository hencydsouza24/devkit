import { expect, fireEvent, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { DocumentRepository } from "@/lib/storage/documents";
import { SIZE_LIMITS } from "@/tools/json-editor/logic/content";
import { createMemoryDocumentRepository } from "@/tools/json-editor/memory-repositories";
import { Harness } from "./workspace-story-harness";
import {
  LEFT,
  RIGHT,
  getDropHandler,
  getRuntime,
  resetHarness,
} from "./workspace-story-support";

const decorators = [
  (Story: () => React.ReactElement) => (
    <div className="flex h-[40rem] w-[72rem] flex-col">
      <Story />
    </div>
  ),
];

const meta = preview.meta({
  component: Harness,
  decorators,
  beforeEach: resetHarness,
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
    await waitFor(() => expect(canvas.getByText("No tabs open.")).toBeVisible());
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
    // The menu fades in, so its first frame is transparent.
    await waitFor(async () => expect(await screen.findByRole("menuitem", { name: /gone\.json/ })).toBeVisible());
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
    await waitFor(() => expect(getDropHandler()).toBeDefined());
    getDropHandler()?.(["/data/a.json", "/data/b.json"]);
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
    await expect(await canvas.findByText("No tabs open.")).toBeVisible();
  },
});

// WebKit does not focus a button on click, so these stories click with `fireEvent`, which
// moves no focus: the panel must be taken from the button's own panel, not the focused one.
export const PanelActionsTargetTheirOwnPanel = meta.story({
  args: { pickPath: "/data/a.json", disk: { "/data/a.json": "[1]" } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("switch", { name: "Split view" }));
    await userEvent.click(await canvas.findByRole("textbox", { name: RIGHT }));
    await userEvent.paste('{"a":1}');
    await userEvent.click(canvas.getByRole("textbox", { name: LEFT }));

    fireEvent.click(canvas.getAllByRole("button", { name: "Format" })[1]!);
    await waitFor(() =>
      expect(canvas.getByRole("textbox", { name: RIGHT })).toHaveValue('{\n  "a": 1\n}'),
    );
    await expect(canvas.getByRole("textbox", { name: LEFT })).toHaveValue("");

    fireEvent.click(canvas.getAllByRole("radio", { name: "Tree" })[1]!);
    await waitFor(() =>
      expect(canvas.getByRole("textbox", { name: RIGHT })).toHaveAttribute("data-mode", "tree"),
    );
    await expect(canvas.getByRole("textbox", { name: LEFT })).toHaveAttribute("data-mode", "text");

    fireEvent.click(canvas.getAllByRole("button", { name: "Open" })[1]!);
    await waitFor(() => expect(canvas.getByRole("textbox", { name: RIGHT })).toHaveValue("[1]"));
    await expect(canvas.getByRole("textbox", { name: LEFT })).toHaveValue("");
    await expect(canvas.getByRole("tab", { name: "Untitled 1" })).toBeVisible();
  },
});

export const SaveDescribesWhatItWrites = meta.story({
  args: {
    disk: { "/data/crlf.json": '{\r\n\t"a": 1\r\n}\r\n' },
    recent: ["/data/crlf.json"],
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByText("Save will write: 2-space indent, LF, trailing newline"),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Recent files" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /crlf\.json/ }));
    await expect(
      await canvas.findByText("Save will write: tab indent, CRLF, trailing newline"),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Compact" }));
    await expect(
      await canvas.findByText("Save will write: minified, CRLF, trailing newline"),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Formatted" }));
    await expect(
      await canvas.findByText("Save will write: 2-space indent, LF, trailing newline"),
    ).toBeVisible();
  },
});

const failing = { saves: false };
const flakyLibrary: DocumentRepository = (() => {
  const base = createMemoryDocumentRepository();
  return {
    ...base,
    update: (id, patch) =>
      failing.saves ? Promise.reject(new Error("disk full")) : base.update(id, patch),
  };
})();

export const NotSavingNoticeAppearsAndClears = meta.story({
  args: { documents: flakyLibrary, autosaveDelayMs: 20 },
  play: async ({ canvas, userEvent }) => {
    const notice = "Library not saving: your text is kept in this session and will be retried";
    const editor = await canvas.findByRole("textbox", { name: LEFT });
    await expect(canvas.queryByText(notice)).not.toBeInTheDocument();

    failing.saves = true;
    await userEvent.click(editor);
    await userEvent.paste("[1]");
    await expect(await canvas.findByText(notice)).toBeVisible();
    await expect(editor).toHaveValue("[1]");

    failing.saves = false;
    await getRuntime()?.autosaver.flush();
    await waitFor(() => expect(canvas.queryByText(notice)).not.toBeInTheDocument());
  },
});
