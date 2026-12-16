import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { createQueue } from "../store/queue";
import { SettingsDialog } from "./settings-dialog";

function item(name: string, target: string) {
  const queue = createQueue({});
  queue.getState().add([name]);
  queue.getState().setTarget(queue.getState().items[0].id, target);
  return queue.getState().items[0];
}

const meta = preview.meta({
  component: SettingsDialog,
  args: { onApply: fn(), item: item("holiday.bmp", "png") },
});

export const Image = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Settings for holiday.bmp" }));
    await userEvent.type(await screen.findByLabelText("Width"), "800");
    await userEvent.click(screen.getByRole("radio", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    await expect(args.onApply).toHaveBeenCalledWith({ metadata: "remove", width: 800 }, "magick");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

export const Video = meta.story({
  args: { item: item("clip.mov", "mp4") },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Settings for clip.mov" }));
    await expect(await screen.findByLabelText("Video bitrate (kbps)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

export const Audio = meta.story({ args: { item: item("talk.wav", "mp3") } });

export const TwoConverters = meta.story({
  args: { item: item("loop.gif", "webp") },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Settings for loop.gif" }));
    await userEvent.click(await screen.findByRole("radio", { name: "ffmpeg" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    await expect(args.onApply).toHaveBeenCalledWith({ metadata: "keep" }, "ffmpeg");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

export const NoSettings = meta.story({
  args: { item: item("notes.md", "html") },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
});
