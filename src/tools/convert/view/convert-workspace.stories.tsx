import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Engines, Output } from "../engines/engine";
import type { ConvertServices, EngineStatus } from "../services";
import { createQueue } from "../store/queue";
import { ConvertWorkspace } from "./convert-workspace";

const output: Output[] = [{ name: "out.tga", bytes: new Uint8Array([1]) }];

function services(installed: boolean): ConvertServices {
  let status: EngineStatus[] = (["ffmpeg", "pandoc", "magick"] as const).map((id) => ({ id, installed, sizeBytes: 0 }));
  return {
    pickFiles: async () => ["/demo/holiday.bmp"],
    openZip: async () => [],
    nameFor: async (path) => path.slice(path.lastIndexOf("/") + 1),
    onDrop: () => () => {},
    engineStatus: async () => status,
    installEngine: async (id) => {
      status = status.map((e) => (e.id === id ? { ...e, installed: true } : e));
    },
    removeEngine: async () => {},
    saveOne: async () => true,
    saveToFolder: async () => true,
    saveZip: async () => true,
  };
}

function setup(paths: string[], engines: Engines, installed = true) {
  const queue = createQueue(engines);
  queue.getState().add(paths);
  return { queue, services: services(installed) };
}

const ok: Engines = { magick: { id: "magick", convert: async () => output } };

const meta = preview.meta({
  component: ConvertWorkspace,
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <div className="flex h-96 flex-col bg-paper text-ink">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
});

export const NoFiles = meta.story({
  args: setup([], ok),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Drop files here/ }));
    await expect(await canvas.findByText("holiday.bmp")).toBeVisible();
  },
});

export const Queued = meta.story({
  args: setup(["/demo/holiday.bmp", "/demo/interview.wav", "/demo/notes.md", "/demo/mystery.xyz"], ok),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Can’t convert this file type")).toBeVisible();
  },
});

export const ConvertOne = meta.story({
  args: setup(["/demo/holiday.bmp"], ok),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Convert" }));
    await expect(await canvas.findByRole("button", { name: "Save" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Save as ZIP" })).toBeVisible();
  },
});

export const Running = meta.story({
  args: setup(["/demo/holiday.bmp"], {
    magick: {
      id: "magick",
      convert: (_job, progress) => {
        progress(0.42);
        return new Promise(() => {});
      },
    },
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Convert" }));
    await expect(await canvas.findByText("42%")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Stop all" })).toBeVisible();
  },
});

export const Failed = meta.story({
  args: setup(["/demo/broken.bmp"], {
    magick: { id: "magick", convert: () => Promise.reject(new Error("improper image header")) },
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Convert" }));
    await expect(await canvas.findByText("Failed")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Clear failed" }));
    await expect(await canvas.findByText(/Drop files here/)).toBeVisible();
  },
});

export const EngineMissing = meta.story({
  args: setup(["/demo/holiday.bmp"], ok, false),
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(/One-time download needed: ImageMagick/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Convert all" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Download" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Convert all" })).toBeEnabled());
  },
});

export const OffersTheOtherConverter = meta.story({
  args: (() => {
    const args = setup(["/demo/loop.gif"], {
      magick: { id: "magick", convert: () => Promise.reject(new Error("too many frames")) },
      ffmpeg: { id: "ffmpeg", convert: async () => output },
    });
    args.queue.getState().setTarget(args.queue.getState().items[0].id, "webp");
    return args;
  })(),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Convert" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Try with ffmpeg" }));
    await expect(await canvas.findByRole("button", { name: "Save" })).toBeVisible();
  },
});

export const OneUnreadableFile = meta.story({
  args: (() => {
    const args = setup(["/demo/first.bmp"], ok);
    args.queue.getState().clear("all");
    return {
      ...args,
      services: {
        ...args.services,
        pickFiles: async () => ["/demo/locked.bmp", "/demo/holiday.bmp"],
        nameFor: async (path: string) => {
          if (path.includes("locked")) throw new Error("permission denied");
          return "holiday.bmp";
        },
      },
    };
  })(),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Drop files here/ }));
    await expect(await canvas.findByText("holiday.bmp")).toBeVisible();
    await expect(await canvas.findByText(/locked\.bmp: permission denied/)).toBeVisible();
  },
});
