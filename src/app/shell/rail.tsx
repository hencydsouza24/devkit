import { categories, type Category } from "@/ui/category";
import type { Tool } from "../tool-registry";

export interface RailProps {
  tools: readonly Tool[];
  activeId: string;
  onSelect: (id: string) => void;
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

export function Rail({ tools, activeId, onSelect }: RailProps) {
  return (
    <nav
      aria-label="Tools"
      className="flex w-[248px] shrink-0 flex-col overflow-y-auto bg-rail py-5 text-rail-text"
    >
      <p className="px-6 pb-4 text-lg font-bold tracking-wide text-white">devkit</p>
      {groupByCategory(tools).map(([category, group]) => (
        <section key={category} className="pb-2">
          <h2 className="px-6 pt-4 pb-1.5 text-xs font-bold uppercase tracking-wider text-rail-muted">
            {category}
          </h2>
          <ul>
            {group.map((tool) => {
              const active = tool.id === activeId;
              return (
                <li key={tool.id}>
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelect(tool.id)}
                    className={`flex w-full items-center gap-3 py-2.5 text-left text-base transition-colors duration-100 ease-out ${
                      active
                        ? "ml-3 w-[calc(100%-0.75rem)] bg-paper pl-3 font-bold text-ink"
                        : "px-6 hover:bg-rail-hover"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`h-[22px] w-2.5 shrink-0 rounded-sm ${categories[tool.category]}`}
                    />
                    {tool.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
