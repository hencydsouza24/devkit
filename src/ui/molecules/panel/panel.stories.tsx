import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Panel } from "./panel";

const sample = `{
  "id": 4821,
  "name": "order",
  "paid": true
}`;

const meta = preview.meta({
  component: Panel,
  decorators: [
    (Story) => (
      <div className="h-64 w-[28rem] p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    title: "OUTPUT",
    meta: "1.2 KB",
    children: <pre className="p-4 font-mono text-sm leading-5">{sample}</pre>,
  },
});

export const WithMeta = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "OUTPUT" })).toBeVisible();
    await expect(canvas.getByText("1.2 KB")).toBeVisible();
  },
});

export const Empty = meta.story({
  args: {
    title: "INPUT",
    meta: undefined,
    children: <p className="p-4 text-sm text-ink-muted">Paste or drop JSON here.</p>,
  },
});
