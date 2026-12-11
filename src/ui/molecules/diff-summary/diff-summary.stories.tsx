import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DiffSummary } from "./diff-summary";

const meta = preview.meta({
  component: DiffSummary,
  args: {
    counts: { added: 2, removed: 1, changed: 2 },
    approximate: false,
    position: null,
    onPrevious: fn(),
    onNext: fn(),
  },
});

export const Counts = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("2 added")).toBeVisible();
    await expect(canvas.getByText("1 removed")).toBeVisible();
    await expect(canvas.getByText("2 changed")).toBeVisible();
    await expect(canvas.getByText("5 in total")).toBeVisible();
    await expect(canvas.queryByText(/Approximate/)).not.toBeInTheDocument();
  },
});

export const WithPosition = meta.story({
  args: { position: { index: 1, total: 5 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("2 of 5")).toBeVisible();
  },
});

export const Approximate = meta.story({
  args: { approximate: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Approximate:/)).toBeVisible();
  },
});

export const NoDifferences = meta.story({
  args: { counts: { added: 0, removed: 0, changed: 0 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No differences")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Next difference" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Previous difference" })).toBeDisabled();
  },
});

export const NavigationCallsBack = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Next difference" }));
    await expect(args.onNext).toHaveBeenCalledOnce();
    await expect(args.onPrevious).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Previous difference" }));
    await expect(args.onPrevious).toHaveBeenCalledOnce();
  },
});
