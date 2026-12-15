import { formatShortcut, isMacPlatform } from "@/lib/shortcuts/shortcuts";
import { categories, type Category } from "@/ui/category";
import type { Tool } from "../tool-registry";

export interface RailProps {
  tools: readonly Tool[];
  activeId: string;
  onSelect: (id: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  settings?: Pick<Tool, "id" | "name">;
}

function groupByCategory(tools: readonly Tool[]) {
  const groups = new Map<Category, Tool[]>();
  for (const tool of tools) {
    const group = groups.get(tool.category);
    if (group) group.push(tool);
    else groups.set(tool.category, [tool]);
  }
  return [...groups];
}

function toolMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function SidebarIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M6 2.5v11" />
      {collapsed ? <path d="M9.5 6.5 11 8l-1.5 1.5" /> : <path d="M11 6.5 9.5 8 11 9.5" />}
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      <path d="M2 5h6M12 5h2M2 11h2M8 11h6" />
      <circle cx="10" cy="5" r="2" />
      <circle cx="6" cy="11" r="2" />
    </svg>
  );
}

export function Rail({
  tools,
  activeId,
  onSelect,
  collapsed = false,
  onToggleCollapse,
  settings,
}: RailProps) {
  const toggleShortcut = formatShortcut("Mod+B", isMacPlatform());
  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <nav
      aria-label="Tools"
      data-collapsed={collapsed ? "true" : "false"}
      className={`flex shrink-0 flex-col overflow-y-auto bg-rail py-4 text-rail-text border-r border-rule native:bg-transparent native:pt-0 transition-[width] duration-150 ease-out ${
        collapsed ? "w-14 native:w-20" : "w-rail"
      }`}
    >
      {/* Room for the traffic lights, and a place to drag the window. */}
      <div data-tauri-drag-region aria-hidden className="hidden h-10 shrink-0 native:block" />
      <div
        className={`flex items-center pb-3 ${
          collapsed ? "justify-center px-2" : "justify-between px-6"
        }`}
      >
        {!collapsed ? (
          <p className="text-lg font-bold tracking-wide text-ink">devkit</p>
        ) : null}
        {onToggleCollapse ? (
          <button
            type="button"
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            title={`${toggleLabel} (${toggleShortcut})`}
            onClick={onToggleCollapse}
            className="inline-flex size-8 items-center justify-center rounded-control text-rail-muted transition-colors duration-100 hover:bg-rail-hover hover:text-ink"
          >
            <SidebarIcon collapsed={collapsed} />
          </button>
        ) : null}
      </div>

      {groupByCategory(tools).map(([category, group]) => (
        <section key={category} className="pb-2">
          {!collapsed ? (
            <h2 className="px-6 pt-3 pb-1.5 text-xs font-bold uppercase tracking-wider text-rail-muted">
              {category}
            </h2>
          ) : (
            <div aria-hidden className="mx-3 my-1.5 h-px bg-rule" />
          )}
          <ul>
            {group.map((tool) => {
              const active = tool.id === activeId;
              if (collapsed) {
                return (
                  <li key={tool.id} className="px-2 py-0.5">
                    <button
                      type="button"
                      aria-label={tool.name}
                      aria-current={active ? "page" : undefined}
                      title={tool.name}
                      onClick={() => onSelect(tool.id)}
                      className={`flex h-9 w-full items-center justify-center gap-1 rounded-control text-xs font-bold tracking-tight transition-colors duration-100 ease-out ${
                        active
                          ? "bg-accent text-accent-fg"
                          : "text-rail-text hover:bg-rail-hover"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`h-4 w-1.5 shrink-0 rounded-sm ${active ? "bg-accent-fg" : categories[tool.category]}`}
                      />
                      {/* Drawn by CSS: as DOM text, "JE" fails axe label-content-name-mismatch. */}
                      <span
                        aria-hidden
                        data-monogram={toolMonogram(tool.name)}
                        className="before:content-[attr(data-monogram)]"
                      />
                    </button>
                  </li>
                );
              }
              return (
                <li key={tool.id}>
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelect(tool.id)}
                    className={`flex w-full items-center gap-3 py-2.5 text-left text-base transition-colors duration-100 ease-out ${
                      active
                        ? "mx-3 w-[calc(100%-1.5rem)] rounded-control bg-accent px-3 font-bold text-accent-fg"
                        : "px-6 hover:bg-rail-hover"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`h-[22px] w-2.5 shrink-0 rounded-sm ${active ? "bg-accent-fg" : categories[tool.category]}`}
                    />
                    <span className="truncate">{tool.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {settings ? (
        <div className={`mt-auto pt-3 ${collapsed ? "px-2" : "px-3"}`}>
          <button
            type="button"
            aria-label={settings.name}
            aria-current={settings.id === activeId ? "page" : undefined}
            title={`${settings.name} (${formatShortcut("Mod+,", isMacPlatform())})`}
            onClick={() => onSelect(settings.id)}
            className={`flex h-9 w-full items-center gap-3 rounded-control text-base transition-colors duration-100 ease-out ${
              collapsed ? "justify-center" : "px-3"
            } ${
              settings.id === activeId ? "bg-accent font-bold text-accent-fg" : "hover:bg-rail-hover"
            }`}
          >
            <SlidersIcon />
            {collapsed ? null : settings.name}
          </button>
        </div>
      ) : null}
    </nav>
  );
}
