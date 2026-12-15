import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { createMemoryNoteRepository } from "@/lib/storage/notes";
import { NotesWorkspace } from "./notes-workspace";

const body = JSON.stringify([{ type: "paragraph", content: "Ship it on Friday" }]);

function seeded() {
  const repository = createMemoryNoteRepository();
  void repository.save({ id: "a", name: "Release plan", content: body });
  return repository;
}

const meta = preview.meta({
  component: NotesWorkspace,
  args: { delayMs: 20 },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <div className="flex h-[36rem] w-[64rem] flex-col">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
});

export const Empty = meta.story({
  args: { repository: createMemoryNoteRepository() },
});

export const OpensTheLatestNote = meta.story({
  args: { repository: seeded() },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Ship it on Friday")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Note title" })).toHaveValue("Release plan");
  },
});

const written = createMemoryNoteRepository();

export const WriteAndAutosave = meta.story({
  args: { repository: written },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New note" }));
    await userEvent.click(await canvas.findByRole("textbox", { name: "Note body" }));
    await userEvent.keyboard("remember the milk");
    await waitFor(async () => {
      const [note] = await written.list();
      await expect((await written.get(note.id))?.content).toContain("remember the milk");
    });
  },
});

export const Delete = meta.story({
  args: { repository: seeded() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Delete Release plan" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await expect(await canvas.findByText("No notes")).toBeVisible();
  },
});

export const SaveFails = meta.story({
  args: {
    repository: { ...seeded(), save: () => Promise.reject(new Error("disk full")) },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole("textbox", { name: "Note title" }), "!");
    await expect(await canvas.findByText(/Not saved/)).toBeVisible();
  },
});

export const UnreadableContent = meta.story({
  args: {
    repository: (() => {
      const repository = createMemoryNoteRepository();
      void repository.save({ id: "x", name: "Broken", content: "{not json" });
      return repository;
    })(),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/could not be read/)).toBeVisible();
  },
});

export const NoDatabase = meta.story({
  args: { repository: createMemoryNoteRepository(), persistent: false },
});

export const VersionAndRestore = meta.story({
  args: { repository: seeded() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "History" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Version message" }), "first draft{Enter}");
    await expect(await canvas.findByText("first draft")).toBeVisible();

    await userEvent.click(canvas.getByText("Ship it on Friday"));
    await userEvent.keyboard(" or Monday");
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Note body" })).toHaveTextContent("Monday"));
    await userEvent.click(canvas.getByRole("button", { name: "Restore first draft" }));

    await expect(await canvas.findByText("Before restore")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Note body" })).not.toHaveTextContent("Monday"));
  },
});
