import { useState } from "react";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";
import { LabeledSwitch } from "@/ui/molecules/labeled-switch/labeled-switch";
import { describeJob, isStale } from "../logic/jobs";
import type { Connection, DatabaseServices, Job, JobInput, Selection } from "../services";
import { Empty, Field, Select, type Run } from "./shared";

interface Props {
  services: DatabaseServices;
  jobs: Job[];
  connections: Connection[];
  run: Run;
  act(work: Promise<unknown>, done?: string): void;
}

const blank: JobInput = { id: "", name: "", source: "", selection: { kind: "all" }, destination: null, drop: false, schedule: null, keep: 5 };

function selectionOf(kind: Selection["kind"], text: string): Selection {
  if (kind === "all") return { kind };
  if (kind === "pattern") return { kind, value: text.trim() };
  return { kind, value: text.split(",").map((name) => name.trim()).filter(Boolean) };
}

function JobForm({ initial, connections, onSave, onCancel }: { initial: JobInput; connections: Connection[]; onSave(job: JobInput): void; onCancel(): void }) {
  const [job, setJob] = useState(initial);
  const [kind, setKind] = useState(initial.selection.kind);
  const [text, setText] = useState(
    initial.selection.kind === "names" ? initial.selection.value.join(", ") : initial.selection.kind === "pattern" ? initial.selection.value : "",
  );
  const patch = (changes: Partial<JobInput>) => setJob({ ...job, ...changes });
  const source = connections.find((c) => c.id === job.source);
  const targets = connections.filter((c) => c.tag !== "prod" && c.id !== job.source && c.recipe === source?.recipe);
  const time = job.schedule ? `${String(job.schedule.hour).padStart(2, "0")}:${String(job.schedule.minute).padStart(2, "0")}` : "22:00";
  return (
    <form
      className="flex max-w-md flex-col gap-4 px-7 py-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ...job, selection: selectionOf(kind, text) });
      }}
    >
      <Field label="Name">
        <Input value={job.name} onValueChange={(name) => patch({ name })} placeholder="Nightly dev to local" required />
      </Field>
      <Select label="From" value={job.source} required onChange={(e) => patch({ source: e.target.value, destination: null })}>
        <option value="">Pick a connection</option>
        {connections.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.tag})</option>)}
      </Select>
      <Select label="To" value={job.destination ?? ""} onChange={(e) => patch({ destination: e.target.value || null })}>
        <option value="">Backup only</option>
        {targets.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.tag})</option>)}
      </Select>
      <Select label="Databases" value={kind} onChange={(e) => setKind(e.target.value as Selection["kind"])}>
        <option value="all">Everything</option>
        <option value="names">Only these</option>
        <option value="pattern">Names matching a pattern</option>
      </Select>
      {kind === "names" ? (
        <Field label="Names, separated by commas">
          <Input value={text} onValueChange={setText} placeholder="users, orders" required />
        </Field>
      ) : kind === "pattern" ? (
        <Field label="Regular expression">
          <Input value={text} onValueChange={setText} placeholder="^(users|tenant_.+)$" spellCheck={false} required />
        </Field>
      ) : null}
      {job.destination ? (
        <LabeledSwitch label="Drop first" ariaLabel="Drop first" checked={job.drop} onChange={(drop) => patch({ drop })} />
      ) : null}
      <LabeledSwitch label="Run every day" ariaLabel="Run every day" checked={job.schedule !== null} onChange={(on) => patch({ schedule: on ? { hour: 22, minute: 0 } : null })} />
      {job.schedule ? (
        <Field label="At">
          <Input
            type="time"
            value={time}
            onValueChange={(value) => {
              const [hour, minute] = value.split(":").map(Number);
              if (Number.isInteger(hour) && Number.isInteger(minute)) patch({ schedule: { hour, minute } });
            }}
          />
        </Field>
      ) : null}
      <Field label="Backups to keep">
        <Input type="number" min={1} value={job.keep} onValueChange={(value) => patch({ keep: Math.max(1, Math.trunc(Number(value)) || 1) })} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm">Save job</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

export function Jobs({ services, jobs, connections, run, act }: Props) {
  const [editing, setEditing] = useState<JobInput | null>(null);
  const [now] = useState(() => Date.now() / 1000);
  if (editing) {
    return (
      <JobForm
        initial={editing}
        connections={connections}
        onCancel={() => setEditing(null)}
        onSave={(job) => act(services.saveJob(job).then(() => setEditing(null)))}
      />
    );
  }
  return (
    <>
      <div className="px-7 py-3">
        <Button size="sm" variant="secondary" onClick={() => setEditing(blank)}>New job</Button>
      </div>
      {jobs.length === 0 ? <Empty>No jobs yet. A job is a backup or a copy you can run again, by hand or every day.</Empty> : null}
      <ul>
        {jobs.map((job) => (
          <li key={job.id} className="border-t border-rule px-7 py-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{job.name}</div>
                <div className="text-xs text-ink-muted">{describeJob(job, connections)}</div>
              </div>
              {job.lastRun ? <StatusBadge status={job.lastRun.ok ? "valid" : "error"} label={job.lastRun.ok ? "OK" : "Failed"} /> : null}
              {job.needsConfirmation ? (
                <Button size="sm" variant="secondary" onClick={() => act(services.confirmJob(job.id))}>Review and allow</Button>
              ) : null}
              <Button size="sm" disabled={job.needsConfirmation || run.running} onClick={() => run.start((options) => services.runJob(job.id, options))}>Run</Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const { needsConfirmation: _, lastRun: __, ...input } = job;
                  setEditing(input);
                }}
              >
                Edit
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act(services.deleteJob(job.id))}>Delete</Button>
            </div>
            {job.lastRun ? (
              <p className={`mt-1 select-text whitespace-pre-wrap text-xs ${job.lastRun.ok ? "text-ink-muted" : "text-error"}`}>
                {new Date(job.lastRun.finished * 1000).toLocaleString()}{job.lastRun.message ? ` · ${job.lastRun.message}` : ""}
              </p>
            ) : null}
            {isStale(job, now) ? <p className="mt-1 text-xs text-error">No run in over 3 days. Check that the schedule is working.</p> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
