import { useState } from "react";
import { expect, fireEvent, fn, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { moveItem } from "./move-item";
import { TabStrip, type TabItem, type TabStripProps } from "./tab-strip";

const tabs = [
  { id: "a", title: "config.json", dirty: false },
  { id: "b", title: "response.json", dirty: true },
  { id: "c", title: "Untitled 3", dirty: false },
];

const meta = preview.meta({
  component: TabStrip,
  args: {
    tabs,
    activeId: "a",
    onSelect: fn(),
    onClose: fn(),
    onNew: fn(),
    onRename: fn(),
    onReorder: fn(),
  },
});

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("tab")).toHaveLength(3);
    await expect(canvas.getByRole("tab", { name: "config.json" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.getByRole("tab", { name: /response\.json/ })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  },
});

export const SelectsATab = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Untitled 3" }));
    await expect(args.onSelect).toHaveBeenCalledOnce();
    await expect(args.onSelect).toHaveBeenCalledWith("c");
  },
});

export const ClosesATab = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByTitle("Close Untitled 3"));
    await expect(args.onClose).toHaveBeenCalledOnce();
    await expect(args.onClose).toHaveBeenCalledWith("c");
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
});

export const ClosesWithDeleteKey = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole("tab", { name: "Untitled 3" }).focus();
    await userEvent.keyboard("{Delete}");
    await expect(args.onClose).toHaveBeenCalledOnce();
    await expect(args.onClose).toHaveBeenCalledWith("c");
  },
});

export const OpensANewTab = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
    await expect(args.onNew).toHaveBeenCalledOnce();
  },
});

export const UnsavedIndicator = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("unsaved")).toHaveLength(1);
    await expect(canvas.getByRole("tab", { name: "unsaved response.json" })).toBeVisible();
  },
});

export const RenamesOnDoubleClick = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.dblClick(canvas.getByRole("tab", { name: "config.json" }));
    const input = canvas.getByRole("textbox", { name: "Rename config.json" });
    await expect(input).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, "settings.json{Enter}");
    await expect(args.onRename).toHaveBeenCalledOnce();
    await expect(args.onRename).toHaveBeenCalledWith("a", "settings.json");
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
});

export const RenamesWithF2 = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole("tab", { name: "config.json" }).focus();
    await userEvent.keyboard("{F2}");
    const input = canvas.getByRole("textbox", { name: "Rename config.json" });
    await userEvent.type(input, "2{Enter}");
    await expect(args.onRename).toHaveBeenCalledOnce();
    await expect(args.onRename).toHaveBeenCalledWith("a", "config.json2");
  },
});

export const RenameEscapeCancels = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.dblClick(canvas.getByRole("tab", { name: "config.json" }));
    await userEvent.keyboard("zzz{Escape}");
    await expect(args.onRename).not.toHaveBeenCalled();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.getByRole("tab", { name: "config.json" })).toBeVisible();
  },
});

export const RenameRejectsEmptyName = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.dblClick(canvas.getByRole("tab", { name: "config.json" }));
    const input = canvas.getByRole("textbox", { name: "Rename config.json" });
    await userEvent.clear(input);
    await userEvent.keyboard("{Enter}");
    await expect(args.onRename).not.toHaveBeenCalled();
    await expect(input).toHaveAttribute("aria-invalid", "true");
  },
});

export const ReordersWithKeyboard = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const middle = canvas.getByRole("tab", { name: /response\.json/ });
    middle.focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await expect(args.onReorder).toHaveBeenLastCalledWith(1, 2);
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await expect(args.onReorder).toHaveBeenLastCalledWith(1, 0);
    await expect(args.onReorder).toHaveBeenCalledTimes(2);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
});

export const KeyboardReorderStopsAtTheEdges = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole("tab", { name: "config.json" }).focus();
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await expect(args.onReorder).not.toHaveBeenCalled();
  },
});

export const ReordersByDragging = meta.story({
  play: async ({ args, canvas }) => {
    const dataTransfer = new DataTransfer();
    const source = canvas.getByRole("tab", { name: "config.json" }).parentElement as HTMLElement;
    const target = canvas.getByRole("tab", { name: "Untitled 3" }).parentElement as HTMLElement;
    await fireEvent.dragStart(source, { dataTransfer });
    await fireEvent.dragOver(target, { dataTransfer });
    await fireEvent.drop(target, { dataTransfer });
    await expect(args.onReorder).toHaveBeenCalledOnce();
    await expect(args.onReorder).toHaveBeenCalledWith(0, 2);
  },
});

export const DescribesItsKeyboardShortcuts = meta.story({
  play: async ({ canvas }) => {
    const tab = canvas.getByRole("tab", { name: "config.json" });
    tab.focus();
    await expect(tab).toHaveAccessibleDescription(
      "Press Delete to close, F2 to rename, Alt plus Left or Right Arrow to reorder.",
    );
  },
});

function Stateful(props: TabStripProps) {
  const [items, setItems] = useState<TabItem[]>(props.tabs);
  const [activeId, setActiveId] = useState(props.activeId);
  return (
    <TabStrip
      {...props}
      tabs={items}
      activeId={activeId}
      onSelect={setActiveId}
      onReorder={(from, to) => setItems((current) => moveItem(current, from, to))}
      onClose={(id) => {
        const remaining = items.filter((item) => item.id !== id);
        setItems(remaining);
        if (id === activeId && remaining[0]) setActiveId(remaining[0].id);
      }}
    />
  );
}

const focusedTabTitles = () => document.activeElement?.getAttribute("data-tab-id");

export const KeyboardReorderKeepsFocusOnTheMovedTab = meta.story({
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("tab", { name: /response\.json/ }).focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await waitFor(() => expect(focusedTabTitles()).toBe("b"));
    await expect(canvas.getAllByRole("tab").map((tab) => tab.dataset.tabId)).toEqual([
      "a",
      "c",
      "b",
    ]);
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await waitFor(() => expect(focusedTabTitles()).toBe("b"));
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await waitFor(() => expect(focusedTabTitles()).toBe("b"));
    await expect(canvas.getAllByRole("tab").map((tab) => tab.dataset.tabId)).toEqual([
      "b",
      "a",
      "c",
    ]);
  },
});

export const KeyboardCloseFocusesTheNeighbour = meta.story({
  render: (args) => <Stateful {...args} />,
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("tab", { name: /response\.json/ }).focus();
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(canvas.getAllByRole("tab")).toHaveLength(2));
    await waitFor(() => expect(focusedTabTitles()).toBe("c"));
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(canvas.getAllByRole("tab")).toHaveLength(1));
    await waitFor(() => expect(focusedTabTitles()).toBe("a"));
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(canvas.queryAllByRole("tab")).toHaveLength(0));
    await expect(document.activeElement).toBe(document.body);
  },
});
