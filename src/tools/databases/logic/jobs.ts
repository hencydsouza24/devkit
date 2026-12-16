import type { Connection, Job, Selection } from "../services";

function describeSelection(selection: Selection): string {
  switch (selection.kind) {
    case "all":
      return "everything";
    case "names":
      return selection.value.join(", ");
    case "pattern":
      return `matching ${selection.value}`;
  }
}

const two = (n: number) => String(n).padStart(2, "0");

export function describeJob(job: Job, connections: readonly Connection[]): string {
  const name = (id: string) => connections.find((c) => c.id === id)?.name ?? "missing connection";
  const parts = [
    `${name(job.source)} → ${job.destination ? name(job.destination) : "backup"}`,
    describeSelection(job.selection),
  ];
  if (job.destination && job.drop) parts.push("drop first");
  if (job.schedule) parts.push(`daily at ${two(job.schedule.hour)}:${two(job.schedule.minute)}`);
  return parts.join(" · ");
}

export function isStale(job: Job, nowSeconds: number): boolean {
  return job.schedule !== null && job.lastRun !== null && nowSeconds - job.lastRun.finished > 3 * 86_400;
}
