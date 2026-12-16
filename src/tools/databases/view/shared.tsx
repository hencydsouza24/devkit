import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/ui/atoms/button/button";
import { Notice } from "@/ui/molecules/notice/notice";

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Select({ label, children, ...props }: ComponentProps<"select"> & { label: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-ink-muted">{label}</label>
      <select
        id={id}
        className="h-9 w-full rounded-control border border-rule bg-panel px-3 text-sm text-ink transition-colors duration-100 hover:border-dot disabled:opacity-50"
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-ink-muted">{label}</span>
      {children}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-7 py-10 text-center text-sm text-ink-muted">{children}</p>;
}

export interface Run {
  lines: string[];
  running: boolean;
  outcome: { ok: boolean; text: string } | null;
  start(work: (options: { onLine(line: string): void; signal: AbortSignal }) => Promise<string | void>): void;
  stop(): void;
  dismiss(): void;
}

/** One long-running operation at a time, with its log. */
export function useRun(onSettled: () => void): Run {
  const [lines, setLines] = useState<string[]>([]);
  const [controller, setController] = useState<AbortController | null>(null);
  const [outcome, setOutcome] = useState<Run["outcome"]>(null);
  return {
    lines,
    running: controller !== null,
    outcome,
    start(work) {
      if (controller) return;
      const next = new AbortController();
      setController(next);
      setLines([]);
      setOutcome(null);
      work({ signal: next.signal, onLine: (line) => setLines((all) => [...all.slice(-499), line]) })
        .then(
          (text) => setOutcome({ ok: true, text: text || "Done" }),
          (error: unknown) => setOutcome({ ok: false, text: message(error) }),
        )
        .finally(() => {
          setController(null);
          onSettled();
        });
    },
    stop: () => controller?.abort(),
    dismiss: () => {
      setLines([]);
      setOutcome(null);
    },
  };
}

export function RunLog({ run }: { run: Run }) {
  if (!run.running && !run.outcome) return null;
  return (
    <div className="border-t border-rule">
      {run.outcome ? (
        <Notice status={run.outcome.ok ? "valid" : "error"} message={run.outcome.text} onDismiss={run.dismiss} />
      ) : (
        <Notice status="pending" message="Running…" actions={<Button size="sm" variant="secondary" onClick={run.stop}>Stop</Button>} />
      )}
      {run.lines.length > 0 ? (
        <pre tabIndex={0} aria-label="Log" className="max-h-40 select-text overflow-auto bg-panel px-7 py-3 font-mono text-xs text-ink-muted">
          {run.lines.join("\n")}
        </pre>
      ) : null}
    </div>
  );
}
