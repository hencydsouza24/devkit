import { useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { LibraryList, type LibraryItem, type LibraryListProps } from "./library-list";

const items: LibraryItem[] = [
  {
    id: "d1",
    name: "config.json",
    kind: "library",
    updatedAt: Date.UTC(2026, 11, 10, 9, 30),
    sizeBytes: 1536,
  },
  {
    id: "d2",
    name: "response.json",
    kind: "file",
    updatedAt: Date.UTC(2026, 11, 9, 18, 5),
    sizeBytes: 420,
  },
  {
    id: "d3",
    name: "Untitled 3",
    kind: "scratch",
    updatedAt: Date.UTC(2026, 11, 1, 7, 0),
    sizeBytes: 2_500_000,
  },
];

const meta = preview.meta({
  component: LibraryList,
  args: {
    items,
    query: "",
    formatUpdatedAt: (ms: number) => new Date(ms).toISOString().slice(0, 10),
    onQueryChange: fn(),
    onOpen: fn(),
    onRename: fn(),
    onDelete: fn(),
  },
});

export const Default = meta.story({
  play: async ({ canvas }) => {
    const rows = canvas.getAllByRole("listitem");
    await expect(rows).toHaveLength(3);
    await expect(rows[0]).toHaveTextContent("config.json");
    await expect(rows[0]).toHaveTextContent("Library");
    await expect(rows[0]).toHaveTextContent("1.5 KB");
    await expect(rows[0]).toHaveTextContent("2026-12-10");
    await expect(rows[1]).toHaveTextContent("File");
    await expect(rows[1]).toHaveTextContent("420 B");
    await expect(rows[2]).toHaveTextContent("Scratch");
    await expect(rows[2]).toHaveTextContent("2.5 MB");
  },
});

export const OpensADocument = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open response.json" }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
    await expect(args.onOpen).toHaveBeenCalledWith("d2");
  },
});

function Filterable(props: LibraryListProps) {
  const [query, setQuery] = useState("");
  const shown = props.items.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <LibraryList
      {...props}
      items={shown}
      query={query}
      onQueryChange={(next) => {
        setQuery(next);
        props.onQueryChange(next);
      }}
    />
  );
}

export const SearchReportsTheQuery = meta.story({
  render: (args) => <Filterable {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search documents" }), "conf");
    await expect(args.onQueryChange).toHaveBeenLastCalledWith("conf");
    await expect(canvas.getAllByRole("listitem")).toHaveLength(1);
    await expect(canvas.getByRole("button", { name: "Open config.json" })).toBeVisible();
  },
});

export const RenamesInline = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Rename config.json" }));
    const input = canvas.getByRole("textbox", { name: "Rename config.json" });
    await expect(input).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, "app.json{Enter}");
    await expect(args.onRename).toHaveBeenCalledOnce();
    await expect(args.onRename).toHaveBeenCalledWith("d1", "app.json");
    await expect(canvas.queryByRole("textbox", { name: "Rename config.json" })).toBeNull();
  },
});

export const RenameEscapeCancels = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Rename config.json" }));
    await userEvent.keyboard("zzz{Escape}");
    await expect(args.onRename).not.toHaveBeenCalled();
    await expect(canvas.getByRole("button", { name: "Open config.json" })).toBeVisible();
  },
});

export const DeleteAsksForConfirmation = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete response.json" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "response.json"?' });
    await expect(dialog).toHaveTextContent("This cannot be undone.");
    await expect(args.onDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await expect(args.onDelete).toHaveBeenCalledOnce();
    await expect(args.onDelete).toHaveBeenCalledWith("d2");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  },
});

export const DeleteCancelled = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete response.json" }));
    await screen.findByRole("alertdialog");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(args.onDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  },
});

export const Empty = meta.story({
  args: { items: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No documents")).toBeVisible();
    await expect(canvas.queryByRole("list")).toBeNull();
  },
});

export const NoResults = meta.story({
  args: { items: [], query: "zzz" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No documents match “zzz”")).toBeVisible();
    await expect(canvas.getByRole("searchbox", { name: "Search documents" })).toHaveValue("zzz");
  },
});
