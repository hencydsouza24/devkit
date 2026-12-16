import { describe, expect, it } from "vitest";
import type { Connection, Job } from "../services";
import { describeJob, isStale } from "./jobs";

const connections: Connection[] = [
  { id: "a", name: "dev", recipe: "mongodb", tag: "dev", fields: {} },
  { id: "b", name: "local", recipe: "mongodb", tag: "local", fields: {} },
];
const job: Job = {
  id: "j", name: "sync", source: "a", destination: "b", drop: true, keep: 5,
  selection: { kind: "pattern", value: "^app_" },
  schedule: { hour: 22, minute: 0 },
  needsConfirmation: false, lastRun: null,
};
const day = 86_400;

describe("describeJob", () => {
  it("says where from, where to, what and when", () => {
    expect(describeJob(job, connections)).toBe("dev → local · matching ^app_ · drop first · daily at 22:00");
  });
  it("describes a backup without a destination or schedule", () => {
    expect(describeJob({ ...job, destination: null, drop: false, schedule: null, selection: { kind: "all" } }, connections)).toBe("dev → backup · everything");
  });
  it("lists picked names and pads the time", () => {
    expect(describeJob({ ...job, drop: false, selection: { kind: "names", value: ["users", "orders"] }, schedule: { hour: 7, minute: 5 } }, connections)).toBe("dev → local · users, orders · daily at 07:05");
  });
});

describe("isStale", () => {
  const ran = (ago: number) => ({ ...job, lastRun: { finished: 10 * day - ago, ok: true, message: "" } });
  it("is stale after three days without a run", () => {
    expect(isStale(ran(3 * day + 1), 10 * day)).toBe(true);
    expect(isStale(ran(2 * day), 10 * day)).toBe(false);
  });
  it("is never stale without a schedule or before the first run", () => {
    expect(isStale({ ...ran(9 * day), schedule: null }, 10 * day)).toBe(false);
    expect(isStale(job, 10 * day)).toBe(false);
  });
});
