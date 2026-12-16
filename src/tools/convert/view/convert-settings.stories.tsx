import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { ConvertServices, EngineStatus } from "../services";
import { useConvertDefaults } from "../store/defaults";
import { ConvertSettings } from "./convert-settings";

function services(): ConvertServices {
  let status: EngineStatus[] = [
    { id: "ffmpeg", installed: true, sizeBytes: 130 * 1048576 },
    { id: "pandoc", installed: false, sizeBytes: 0 },
  ];
  return {
    pickFiles: async () => [],
    openZip: async () => [],
    nameFor: async (path) => path,
    onDrop: () => () => {},
    engineStatus: async () => status,
    installEngine: async (id) => {
      status = status.map((e) => (e.id === id ? { ...e, installed: true, sizeBytes: 190 * 1048576 } : e));
    },
    removeEngine: async () => {},
    saveOne: async () => true,
    saveToFolder: async () => true,
    saveZip: async () => true,
  };
}

const meta = preview.meta({
  component: ConvertSettings,
  args: { services: services() },
  beforeEach: () => {
    useConvertDefaults.setState({ template: "%name%", targets: {}, metadata: "keep", detect: false });
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <div className="max-w-xl bg-paper p-7 text-ink">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
});

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("130 MB")).toBeVisible();
  },
});

export const ChangeDefaults = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "Remove" }));
    await expect(useConvertDefaults.getState().metadata).toBe("remove");
    await userEvent.click(canvas.getByRole("switch", { name: "Detect file type from contents" }));
    await expect(useConvertDefaults.getState().detect).toBe(true);
  },
});

export const DownloadAConverter = meta.story({
  args: { services: services() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Download pandoc" }));
    await expect(await canvas.findByRole("button", { name: "Delete pandoc" })).toBeVisible();
  },
});
