import { Suspense } from "react";
import { useShortcuts } from "@/lib/shortcuts/use-shortcuts";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";
import type { Tool } from "../tool-registry";
import { Rail } from "./rail";
import { useShellStore } from "./shell-store";
import { StatusStrip } from "./status-strip";
import { useStatusStore } from "./status-store";
import { TopBar } from "./top-bar";

export interface ShellProps {
  tools: readonly Tool[];
  /** A page pinned to the bottom of the sidebar, opened with Mod+, */
  settings?: Pick<Tool, "id" | "name" | "component">;
}

export function Shell({ tools, settings }: ShellProps) {
  const activeId = useShellStore((state) => state.activeId);
  const railCollapsed = useShellStore((state) => state.railCollapsed);
  const setActiveId = useShellStore((state) => state.setActiveId);
  const toggleRail = useShellStore((state) => state.toggleRail);
  const items = useStatusStore((state) => state.items);

  useShortcuts([
    {
      combo: "Mod+B",
      description: "Toggle sidebar",
      run: toggleRail,
    },
    {
      combo: "Mod+,",
      description: "Open settings",
      run: () => {
        if (settings) setActiveId(settings.id);
      },
    },
  ]);

  const active =
    [...tools, ...(settings ? [settings] : [])].find((page) => page.id === activeId) ?? tools[0];
  if (!active) return null;
  const ActiveTool = active.component;

  return (
    <div className="flex min-h-0 flex-1">
      <Rail
        tools={tools}
        activeId={active.id}
        onSelect={setActiveId}
        collapsed={railCollapsed}
        onToggleCollapse={toggleRail}
        settings={settings}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar title={active.name} />
        <main key={active.id} className="flex min-h-0 flex-1 animate-fade flex-col">
          <Suspense
            fallback={
              <p role="status" className="p-7">
                <StatusBadge status="pending" label="Loading tool" />
              </p>
            }
          >
            <ActiveTool />
          </Suspense>
        </main>
        <StatusStrip items={items} />
      </div>
    </div>
  );
}
