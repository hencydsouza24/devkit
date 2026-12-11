import { expect, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Harness } from "./workspace-story-harness";
import {
  LEFT,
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
    await expect(
      await canvas.findByText("Duplicate keys: last value wins; earlier values are removed on save (a)"),
    ).toBeVisible();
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

export const ClosingTheLastTabShowsEmptyState = meta.story({
  play: async ({ canvas, userEvent }) => {
    const only = await canvas.findByRole("tab", { name: "Untitled 1" });
    only.focus();
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(canvas.queryAllByRole("tab")).toHaveLength(0));
    await expect(await canvas.findByText("No tabs open.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
    await waitFor(() => expect(canvas.getByRole("tab")).toHaveAccessibleName("Untitled 1"));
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
