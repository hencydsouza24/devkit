import { Suspense } from "react";
import { StatusBadge } from "@/ui/status-badge/status-badge";
import type { Tool } from "../tool-registry";
import { Rail } from "./rail";
import { useShellStore } from "./shell-store";
import { StatusStrip } from "./status-strip";
import { useStatusStore } from "./status-store";
import { TopBar } from "./top-bar";

export interface ShellProps {
  tools: readonly Tool[];
}

export function Shell({ tools }: ShellProps) {
  const activeId = useShellStore((state) => state.activeId);
  const setActiveId = useShellStore((state) => state.setActiveId);
  const items = useStatusStore((state) => state.items);

  const active = tools.find((tool) => tool.id === activeId) ?? tools[0];
  if (!active) return null;
  const ActiveTool = active.component;

  return (
    <div className="flex min-h-0 flex-1">
      <Rail tools={tools} activeId={active.id} onSelect={setActiveId} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar title={active.name} />
        <main className="flex min-h-0 flex-1 flex-col">
          <Suspense
            fallback={
              <p role="status" className="p-7">
                <StatusBadge status="pending" label="Loading tool" />
              </p>
            }
          >
            <ActiveTool key={active.id} />
          </Suspense>
        </main>
        <StatusStrip items={items} />
      </div>
    </div>
  );
}
