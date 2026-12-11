import { useState } from "react";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { SegmentedControl } from "./segmented-control";

type Mode = "text" | "tree";

const options: { value: Mode; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "tree", label: "Tree" },
];

const meta = preview.meta({
  component: SegmentedControl<Mode>,
  args: { value: "text", options, onChange: fn(), ariaLabel: "Editor mode" },
});

export const TextSelected = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radiogroup", { name: "Editor mode" })).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Text" })).toBeChecked();
    await expect(canvas.getByRole("radio", { name: "Tree" })).not.toBeChecked();
  },
});

export const TreeSelected = meta.story({
  args: { value: "tree" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: "Tree" })).toBeChecked();
  },
});

export const ClickChangesValue = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "Tree" }));
    await expect(args.onChange).toHaveBeenCalledOnce();
    await expect(args.onChange).toHaveBeenCalledWith("tree");
  },
});

function Controlled(props: Parameters<typeof SegmentedControl<Mode>>[0]) {
  const [value, setValue] = useState(props.value);
  return (
    <SegmentedControl
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        props.onChange(next);
      }}
    />
  );
}

export const ArrowKeysChangeValue = meta.story({
  render: (args) => <Controlled {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole("radio", { name: "Text" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(args.onChange).toHaveBeenLastCalledWith("tree");
    await expect(canvas.getByRole("radio", { name: "Tree" })).toBeChecked();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(args.onChange).toHaveBeenLastCalledWith("text");
    await expect(canvas.getByRole("radio", { name: "Text" })).toBeChecked();
  },
});
