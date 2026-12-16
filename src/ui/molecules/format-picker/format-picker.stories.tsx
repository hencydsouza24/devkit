import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { FormatPicker } from "./format-picker";

const meta = preview.meta({
  component: FormatPicker,
  args: {
    ariaLabel: "Convert to",
    value: "webp",
    onChange: fn(),
    groups: [
      { label: "Image", options: ["png", "jpg", "webp", "avif"] },
      { label: "Video", options: ["mp4", "webm"] },
    ],
  },
});

export const Selected = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Convert to" })).toHaveTextContent(".webp");
  },
});

export const Empty = meta.story({ args: { value: null } });

export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Convert to" })).toBeDisabled();
  },
});

export const SearchAndPick = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Convert to" }));
    await userEvent.type(await screen.findByLabelText("Search formats"), "mp4");
    await waitFor(() => expect(screen.queryByRole("option", { name: ".png" })).toBeNull());
    await userEvent.click(screen.getByRole("option", { name: ".mp4" }));
    await expect(args.onChange).toHaveBeenCalledWith("mp4");
    await waitFor(() => expect(screen.queryByRole("option", { name: ".mp4" })).toBeNull());
  },
});
