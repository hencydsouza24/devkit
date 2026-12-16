import { Channel, invoke } from "@tauri-apps/api/core";

export type Tag = "local" | "dev" | "prod";

export interface RecipeField {
  key: string;
  label: string;
  secret: boolean;
  default: string;
}

export interface RecipeInfo {
  id: string;
  name: string;
  bundled: boolean;
  approved: boolean;
  canList: boolean;
  yaml: string;
  fields: RecipeField[];
  missingTools: { bin: string; install: string }[];
  error: string | null;
}

export interface Connection {
  id: string;
  name: string;
  recipe: string;
  tag: Tag;
  /** Non-secret values only; secrets never come back from Rust. */
  fields: Record<string, string>;
}

export interface ConnectionInput extends Omit<Connection, "id"> {
  id: string | null;
}

export type Selection =
  | { kind: "all" }
  | { kind: "names"; value: string[] }
  | { kind: "pattern"; value: string };

export interface JobInput {
  id: string;
  name: string;
  source: string;
  selection: Selection;
  destination: string | null;
  drop: boolean;
  schedule: { hour: number; minute: number } | null;
  keep: number;
}

export interface Job extends JobInput {
  needsConfirmation: boolean;
  /** `finished` is seconds since the Unix epoch. */
  lastRun: { finished: number; ok: boolean; message: string } | null;
}

export interface Snapshot {
  path: string;
  manifest: {
    recipe: string;
    source_name: string;
    units: { name: string; bytes: number }[];
    verified: boolean;
    /** Nanoseconds since the Unix epoch. */
    created: number;
  };
}

/** A long-running call: log lines stream to `onLine` until it settles or `signal` aborts. */
export interface RunOptions {
  onLine(line: string): void;
  signal: AbortSignal;
}

export interface DatabaseServices {
  recipes(): Promise<RecipeInfo[]>;
  saveRecipe(id: string, yaml: string): Promise<void>;
  deleteRecipe(id: string): Promise<void>;
  approveRecipe(id: string): Promise<void>;
  importRecipe(): Promise<void>;
  exportRecipe(id: string): Promise<void>;
  connections(): Promise<Connection[]>;
  saveConnection(input: ConnectionInput): Promise<void>;
  deleteConnection(id: string): Promise<void>;
  testConnection(id: string): Promise<void>;
  listUnits(id: string): Promise<string[]>;
  jobs(): Promise<Job[]>;
  saveJob(job: JobInput): Promise<string>;
  deleteJob(id: string): Promise<void>;
  confirmJob(id: string): Promise<void>;
  runJob(id: string, run: RunOptions): Promise<string>;
  backup(connection: string, selection: Selection, run: RunOptions): Promise<void>;
  restore(snapshot: string, target: string, drop: boolean, run: RunOptions): Promise<void>;
  snapshots(): Promise<Snapshot[]>;
  deleteSnapshot(path: string): Promise<void>;
  reveal(path: string): Promise<void>;
  importSnapshot(recipe: string): Promise<void>;
  root(): Promise<string>;
  pickRoot(): Promise<void>;
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }
}

async function streamed<T>(command: string, args: Record<string, unknown>, run: RunOptions): Promise<T> {
  run.signal.throwIfAborted();
  const runId = crypto.randomUUID();
  const log = new Channel<string>();
  log.onmessage = run.onLine;
  const cancel = () => void invoke("db_cancel", { runId });
  run.signal.addEventListener("abort", cancel, { once: true });
  try {
    return await call<T>(command, { ...args, runId, log });
  } finally {
    run.signal.removeEventListener("abort", cancel);
  }
}

export const nativeServices: DatabaseServices = {
  recipes: () => call("db_recipes"),
  saveRecipe: (id, yaml) => call("db_save_recipe", { id, yaml }),
  deleteRecipe: (id) => call("db_delete_recipe", { id }),
  approveRecipe: (id) => call("db_approve_recipe", { id }),
  importRecipe: async () => void (await call("db_import_recipe")),
  exportRecipe: (id) => call("db_export_recipe", { id }),
  connections: () => call("db_connections"),
  saveConnection: async (input) => void (await call("db_save_connection", { input })),
  deleteConnection: (id) => call("db_delete_connection", { id }),
  testConnection: (id) => call("db_test_connection", { id }),
  listUnits: (id) => call("db_list_units", { id }),
  jobs: () => call("db_jobs"),
  saveJob: (job) => call("db_save_job", { job }),
  deleteJob: (id) => call("db_delete_job", { id }),
  confirmJob: (id) => call("db_confirm_job", { id }),
  runJob: (id, run) => streamed("db_run_job", { id }, run),
  backup: async (connection, selection, run) => void (await streamed("db_backup", { connection, selection }, run)),
  restore: (snapshot, target, drop, run) => streamed("db_restore", { snapshot, target, drop }, run),
  snapshots: () => call("db_snapshots"),
  deleteSnapshot: (path) => call("db_delete_snapshot", { path }),
  reveal: (path) => call("db_reveal", { path }),
  importSnapshot: async (recipe) => void (await call("db_import_snapshot", { recipe })),
  root: () => call("db_root"),
  pickRoot: async () => void (await call("db_pick_root")),
};
