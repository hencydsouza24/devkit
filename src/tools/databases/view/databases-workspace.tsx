import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Notice } from "@/ui/molecules/notice/notice";
import { SegmentedControl } from "@/ui/molecules/segmented-control/segmented-control";
import type { DatabaseServices } from "../services";
import { Backups } from "./backups";
import { Connections } from "./connections";
import { Jobs } from "./jobs";
import { Recipes } from "./recipes";
import { message, RunLog, useRun } from "./shared";

const TABS = [
  { value: "jobs", label: "Jobs" },
  { value: "connections", label: "Connections" },
  { value: "backups", label: "Backups" },
  { value: "recipes", label: "Recipes" },
] as const;

type TabId = (typeof TABS)[number]["value"];

export interface DatabasesWorkspaceProps {
  services: DatabaseServices;
}

export function DatabasesWorkspace({ services }: DatabasesWorkspaceProps) {
  const [tab, setTab] = useState<TabId>("jobs");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const client = useQueryClient();
  const refresh = () => void client.invalidateQueries({ queryKey: ["databases"] });
  // Scheduled runs happen in another process, so the jobs list is polled.
  const jobs = useQuery({ queryKey: ["databases", "jobs"], queryFn: () => services.jobs(), refetchInterval: 30_000 });
  const connections = useQuery({ queryKey: ["databases", "connections"], queryFn: () => services.connections() });
  const recipes = useQuery({ queryKey: ["databases", "recipes"], queryFn: () => services.recipes() });
  const snapshots = useQuery({ queryKey: ["databases", "snapshots"], queryFn: () => services.snapshots() });
  const root = useQuery({ queryKey: ["databases", "root"], queryFn: () => services.root() });
  const run = useRun(refresh);

  const act = (work: Promise<unknown>, done?: string) => {
    setNotice(null);
    work
      .then(() => {
        if (done) setNotice({ ok: true, text: done });
      })
      .catch((error: unknown) => {
        // Declining a native confirmation is not an error worth showing.
        if (message(error) !== "cancelled") setNotice({ ok: false, text: message(error) });
      })
      .finally(refresh);
  };

  const loadError = [jobs, connections, recipes, snapshots].find((q) => q.isError)?.error;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-rule px-7 py-3">
        <SegmentedControl<TabId> ariaLabel="Databases section" value={tab} options={[...TABS]} onChange={setTab} />
      </div>
      {notice ? <Notice status={notice.ok ? "valid" : "error"} message={notice.text} onDismiss={() => setNotice(null)} /> : null}
      {loadError ? <Notice status="error" message={message(loadError)} /> : null}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {tab === "jobs" ? (
          <Jobs services={services} jobs={jobs.data ?? []} connections={connections.data ?? []} run={run} act={act} />
        ) : tab === "connections" ? (
          <Connections services={services} connections={connections.data ?? []} recipes={recipes.data ?? []} act={act} />
        ) : tab === "backups" ? (
          <Backups services={services} snapshots={snapshots.data ?? []} connections={connections.data ?? []} recipes={recipes.data ?? []} root={root.data ?? ""} run={run} act={act} />
        ) : (
          <Recipes services={services} recipes={recipes.data ?? []} act={act} />
        )}
      </div>
      <RunLog run={run} />
    </div>
  );
}
