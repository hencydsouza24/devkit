import { expect, fireEvent, fn } from "storybook/test";
import preview from "../../../.storybook/preview";
import { TabStrip } from "./tab-strip";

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
