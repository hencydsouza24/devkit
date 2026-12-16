import { useState } from "react";
import { formatSize } from "@/lib/files/format-size";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import { LabeledSwitch } from "@/ui/molecules/labeled-switch/labeled-switch";
import type { Connection, DatabaseServices, RecipeInfo, Snapshot } from "../services";
import { Empty, Field, Select, type Run } from "./shared";

interface Props {
  services: DatabaseServices;
  snapshots: Snapshot[];
  connections: Connection[];
  recipes: RecipeInfo[];
  root: string;
  run: Run;
  act(work: Promise<unknown>, done?: string): void;
}

function RestoreForm({ snapshot, services, connections, run, onClose }: { snapshot: Snapshot; services: DatabaseServices; connections: Connection[]; run: Run; onClose(): void }) {
  const [targetId, setTargetId] = useState("");
  const [drop, setDrop] = useState(false);
  const [safety, setSafety] = useState(true);
  const [typed, setTyped] = useState("");
  const targets = connections.filter((c) => c.tag !== "prod" && c.recipe === snapshot.manifest.recipe);
  const target = targets.find((c) => c.id === targetId);
  const units = snapshot.manifest.units.map((u) => u.name);
  return (
    <form
      className="flex max-w-md flex-col gap-4 px-7 py-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!target) return;
        onClose();
        run.start(async (options) => {
          if (drop && safety) {
            const existing = (await services.listUnits(target.id)).filter((name) => units.includes(name));
            if (existing.length > 0) await services.backup(target.id, { kind: "names", value: existing }, options);
          }
          await services.restore(snapshot.path, target.id, drop, options);
          return `Restored into ${target.name}`;
        });
      }}
    >
      <p className="text-sm">
        Restore <strong>{units.join(", ")}</strong> from {snapshot.manifest.source_name}.
      </p>
      <Select label="Restore into" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
        <option value="">Pick a connection</option>
        {targets.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.tag})</option>)}
      </Select>
      <LabeledSwitch label="Drop first" ariaLabel="Drop first" checked={drop} onChange={setDrop} />
      {drop && target ? (
        <>
          <LabeledSwitch label="Back up the target first" ariaLabel="Back up the target first" checked={safety} onChange={setSafety} />
          <Field label={`Type ${target.name} to confirm`}>
            <Input value={typed} onValueChange={setTyped} autoComplete="off" spellCheck={false} />
          </Field>
        </>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant={drop ? "destructive" : "primary"} disabled={!target || run.running || (drop && typed !== target.name)}>Start restore</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

export function Backups({ services, snapshots, connections, recipes, root, run, act }: Props) {
  const [restoring, setRestoring] = useState<Snapshot | null>(null);
  const [source, setSource] = useState("");
  const [importAs, setImportAs] = useState("");
  if (restoring) return <RestoreForm snapshot={restoring} services={services} connections={connections} run={run} onClose={() => setRestoring(null)} />;
  return (
    <>
      <div className="flex flex-wrap items-end gap-2 px-7 py-3">
        <Select label="Back up now" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Pick a connection</option>
          {connections.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.tag})</option>)}
        </Select>
        <Button
          variant="secondary"
          disabled={!source || run.running}
          onClick={() => run.start((options) => services.backup(source, { kind: "all" }, options).then(() => "Backup finished"))}
        >
          Back up everything
        </Button>
        <span className="ml-auto" />
        <Select label="Import a folder of existing dumps" value={importAs} onChange={(e) => setImportAs(e.target.value)}>
          <option value="">Pick its database type</option>
          {recipes.filter((r) => !r.error).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <Button variant="secondary" disabled={!importAs} onClick={() => act(services.importSnapshot(importAs))}>Choose folder</Button>
      </div>
      {snapshots.length === 0 ? <Empty>No backups yet.</Empty> : null}
      <ul>
        {snapshots.map((snapshot) => (
          <li key={snapshot.path} className="flex items-center gap-3 border-t border-rule px-7 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{snapshot.manifest.source_name}</div>
              <div className="text-xs text-ink-muted">
                {new Date(snapshot.manifest.created / 1e6).toLocaleString()}
                {snapshot.manifest.verified ? "" : " · not verified"}
              </div>
              <div className="truncate text-xs text-ink-muted">
                {snapshot.manifest.units.map((u) => `${u.name} · ${formatSize(u.bytes)}`).join(", ")}
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setRestoring(snapshot)}>Restore</Button>
            <Button size="sm" variant="ghost" onClick={() => act(services.reveal(snapshot.path))}>Show in Finder</Button>
            <Button size="sm" variant="ghost" onClick={() => act(services.deleteSnapshot(snapshot.path))}>Delete</Button>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2 border-t border-rule px-7 py-3 text-xs text-ink-muted">
        <span className="min-w-0 truncate">Backups are kept in {root}</span>
        <Button size="sm" variant="ghost" onClick={() => act(services.pickRoot())}>Change folder</Button>
      </div>
    </>
  );
}
