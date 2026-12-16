import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Connection, DatabaseServices, Job, RecipeInfo, Snapshot } from "../services";
import { DatabasesWorkspace } from "./databases-workspace";

const mongo: RecipeInfo = {
  id: "mongodb", name: "MongoDB", bundled: true, approved: true, canList: true, yaml: "name: MongoDB",
  fields: [{ key: "uri", label: "Connection string", secret: true, default: "mongodb://localhost:27017" }],
  missingTools: [], error: null,
};
const connections: Connection[] = [
  { id: "dev", name: "shop dev", recipe: "mongodb", tag: "dev", fields: {} },
  { id: "local", name: "shop local", recipe: "mongodb", tag: "local", fields: {} },
  { id: "prod", name: "shop prod", recipe: "mongodb", tag: "prod", fields: {} },
];
const job: Job = {
  id: "j1", name: "Nightly sync", source: "dev", destination: "local", drop: true, keep: 5,
  selection: { kind: "pattern", value: "^shop_" }, schedule: { hour: 22, minute: 0 },
  needsConfirmation: false, lastRun: null,
};
const snapshot: Snapshot = {
  path: "/Users/me/devkit-backups/shop-dev-1",
  manifest: { recipe: "mongodb", source_name: "shop dev", verified: true, created: 1.79e18, units: [{ name: "users", bytes: 2048 }] },
};

function services(overrides: Partial<DatabaseServices> = {}): DatabaseServices {
  return {
    recipes: async () => [mongo],
    saveRecipe: fn(async () => {}),
    deleteRecipe: fn(async () => {}),
    approveRecipe: fn(async () => {}),
    importRecipe: fn(async () => {}),
    exportRecipe: fn(async () => {}),
    connections: async () => connections,
    saveConnection: fn(async () => {}),
    deleteConnection: fn(async () => {}),
    testConnection: fn(async () => {}),
    listUnits: async () => ["users", "shop_one"],
    jobs: async () => [job],
    saveJob: fn(async () => "j1"),
    deleteJob: fn(async () => {}),
    confirmJob: fn(async () => {}),
    runJob: fn(async () => "2 databases"),
    backup: fn(async () => {}),
    restore: fn(async () => {}),
    snapshots: async () => [snapshot],
    deleteSnapshot: fn(async () => {}),
    reveal: fn(async () => {}),
    importSnapshot: fn(async () => {}),
    root: async () => "/Users/me/devkit-backups",
    pickRoot: fn(async () => {}),
    ...overrides,
  };
}

const meta = preview.meta({
  component: DatabasesWorkspace,
  args: { services: services() },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <div className="flex h-[36rem] flex-col bg-paper text-ink">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
});

export const Jobs = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Nightly sync")).toBeVisible();
    await expect(canvas.getByText("shop dev → shop local · matching ^shop_ · drop first · daily at 22:00")).toBeVisible();
  },
});

export const NoJobs = meta.story({
  args: { services: services({ jobs: async () => [] }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No jobs yet/)).toBeVisible();
  },
});

export const JobFailedLastTime = meta.story({
  args: { services: services({ jobs: async () => [{ ...job, lastRun: { finished: Date.now() / 1000, ok: false, message: "mongodump is not installed" } }] }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Failed")).toBeVisible();
    await expect(canvas.getByText(/mongodump is not installed/)).toBeVisible();
  },
});

export const JobStale = meta.story({
  args: { services: services({ jobs: async () => [{ ...job, lastRun: { finished: 1000, ok: true, message: "" } }] }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No run in over 3 days/)).toBeVisible();
  },
});

const confirmJob = fn(async () => {});
export const JobNeedsConfirmation = meta.story({
  args: { services: services({ confirmJob, jobs: async () => [{ ...job, needsConfirmation: true }] }) },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole("button", { name: "Run" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Review and allow" }));
    await waitFor(() => expect(confirmJob).toHaveBeenCalledWith("j1"));
  },
});

export const JobRunning = meta.story({
  args: {
    services: services({
      runJob: (_id, run) =>
        new Promise((_resolve, reject) => {
          run.onLine("backing up shop_one");
          run.signal.addEventListener("abort", () => reject(new Error("cancelled")));
        }),
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Run" }));
    await expect(await canvas.findByText("backing up shop_one")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Stop" }));
    await expect(await canvas.findByText("cancelled")).toBeVisible();
  },
});

const saveJob = fn(async () => "new");
export const CreateJob = meta.story({
  args: { services: services({ saveJob, jobs: async () => [] }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "New job" }));
    await userEvent.type(canvas.getByLabelText("Name"), "Copy users");
    await userEvent.selectOptions(canvas.getByLabelText("From"), "dev");
    await userEvent.selectOptions(canvas.getByLabelText("To"), "local");
    await userEvent.click(canvas.getByRole("button", { name: "Save job" }));
    await waitFor(() =>
      expect(saveJob).toHaveBeenCalledWith({ id: "", name: "Copy users", source: "dev", destination: "local", drop: false, keep: 5, schedule: null, selection: { kind: "all" } }),
    );
  },
});

export const NoConnections = meta.story({
  args: { services: services({ connections: async () => [], jobs: async () => [] }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Connections" }));
    await expect(await canvas.findByText(/No connections yet/)).toBeVisible();
  },
});

const saveConnection = fn(async () => {});
export const AddConnection = meta.story({
  args: { services: services({ saveConnection, connections: async () => [] }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Connections" }));
    await userEvent.click(await canvas.findByRole("button", { name: "New connection" }));
    await userEvent.type(canvas.getByLabelText("Name"), "blog local");
    const secret = canvas.getByLabelText("Connection string");
    await expect(secret).toHaveAttribute("type", "password");
    await userEvent.type(secret, "mongodb://localhost:27018");
    await userEvent.click(canvas.getByRole("button", { name: "Save connection" }));
    await waitFor(() =>
      expect(saveConnection).toHaveBeenCalledWith({ id: null, name: "blog local", recipe: "mongodb", tag: "local", fields: { uri: "mongodb://localhost:27018" } }),
    );
  },
});

export const ConnectionTestFails = meta.story({
  args: { services: services({ connections: async () => connections.slice(0, 1), testConnection: async () => { throw new Error("Authentication failed"); } }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Connections" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Test" }));
    await expect(await canvas.findByText("Authentication failed")).toBeVisible();
  },
});

export const Backups = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Backups" }));
    await expect(await canvas.findByText("shop dev")).toBeVisible();
    await expect(canvas.getByText(/users · 2.0 KB/)).toBeVisible();
  },
});

export const ProdIsNotARestoreTarget = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Backups" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Restore" }));
    await expect(await canvas.findByRole("option", { name: /shop local/ })).toBeInTheDocument();
    await expect(canvas.queryByRole("option", { name: /shop prod/ })).not.toBeInTheDocument();
  },
});

const restore = fn(async () => {});
const backup = fn(async () => {});
export const DropFirstNeedsTheNameTyped = meta.story({
  args: { services: services({ restore, backup }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Backups" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Restore" }));
    await userEvent.selectOptions(await canvas.findByLabelText("Restore into"), "local");
    await userEvent.click(canvas.getByRole("switch", { name: "Drop first" }));
    const go = canvas.getByRole("button", { name: "Start restore" });
    await expect(go).toBeDisabled();
    await userEvent.type(canvas.getByLabelText(/Type shop local/), "shop local");
    await userEvent.click(go);
    await waitFor(() => expect(restore).toHaveBeenCalledWith(snapshot.path, "local", true, expect.anything()));
    // The target's existing copy of the same database is saved before it is dropped.
    await expect(backup).toHaveBeenCalledWith("local", { kind: "names", value: ["users"] }, expect.anything());
  },
});

export const RecipeNeedsApproval = meta.story({
  args: { services: services({ recipes: async () => [mongo, { ...mongo, id: "clickhouse", name: "ClickHouse", bundled: false, approved: false }] }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Recipes" }));
    await expect(await canvas.findByRole("button", { name: "Review and allow" })).toBeVisible();
  },
});

export const RecipeWithAnError = meta.story({
  args: { services: services({ saveRecipe: async () => { throw new Error("unknown placeholder: hots"); } }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Recipes" }));
    await userEvent.click(await canvas.findByRole("button", { name: "New recipe" }));
    await userEvent.type(canvas.getByLabelText("Recipe id"), "mine");
    await userEvent.click(canvas.getByRole("button", { name: "Save recipe" }));
    await expect(await canvas.findByText("unknown placeholder: hots")).toBeVisible();
  },
});

export const ToolMissing = meta.story({
  args: { services: services({ recipes: async () => [{ ...mongo, missingTools: [{ bin: "mongodump", install: "brew install mongodb-database-tools" }] }] }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: "Recipes" }));
    await expect(await canvas.findByText(/brew install mongodb-database-tools/)).toBeVisible();
    await expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  },
});
