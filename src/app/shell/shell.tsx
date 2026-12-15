import { Suspense, useEffect, type ReactNode } from "react";
import { onNativeEvent } from "@/lib/native/native";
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
  /** Shown above the page title. Inside the content column, so the sidebar always reaches the window's top edge. */
  banner?: ReactNode;
}

export function Shell({ tools, settings, banner }: ShellProps) {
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

  const settingsId = settings?.id;
  useEffect(() => {
    const offs = [
      onNativeEvent("toggle-sidebar", toggleRail),
      onNativeEvent("open-settings", () => {
        if (settingsId) setActiveId(settingsId);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [toggleRail, setActiveId, settingsId]);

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
      <div className="flex min-w-0 flex-1 flex-col bg-paper">
        {banner}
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
