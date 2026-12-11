import { Tabs } from "@base-ui/react/tabs";
import {
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Button } from "@/ui/atoms/button/button";
import { InlineRename } from "@/ui/molecules/inline-rename/inline-rename";

export interface TabItem {
  id: string;
  title: string;
  dirty: boolean;
}

export interface TabStripProps {
  tabs: TabItem[];
  activeId: string;
  onSelect(id: string): void;
  onClose(id: string): void;
  onNew(): void;
  onRename(id: string, title: string): void;
  onReorder(from: number, to: number): void;
}

interface DragState {
  from: number;
  over: number;
}

interface Renaming {
  id: string;
  left: number;
  width: number;
}

export function TabStrip({
  tabs,
  activeId,
  onSelect,
  onClose,
  onNew,
  onRename,
  onReorder,
}: TabStripProps) {
  const [renaming, setRenaming] = useState<Renaming | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const renamingTab = renaming ? tabs.find((tab) => tab.id === renaming.id) : undefined;

  function startRename(id: string, tabElement: HTMLElement) {
    const strip = stripRef.current;
    if (!strip) return;
    const tabBox = tabElement.getBoundingClientRect();
    const stripBox = strip.getBoundingClientRect();
    setRenaming({ id, left: tabBox.left - stripBox.left, width: Math.max(tabBox.width, 160) });
  }

  function tabElement(id: string) {
    return stripRef.current?.querySelector<HTMLElement>(
      `[role="tab"][data-tab-id="${CSS.escape(id)}"]`,
    );
  }

  function endRename(id: string) {
    setRenaming(null);
    tabElement(id)?.focus();
  }

  // The parent applies the change after our callback returns, so look at the DOM afterwards.
  function focusAfterReorder(id: string) {
    queueMicrotask(() => tabElement(id)?.focus());
  }

  function focusAfterClose(closedId: string, neighbourId: string | undefined) {
    queueMicrotask(() => {
      if (neighbourId !== undefined && tabElement(closedId) === null)
        tabElement(neighbourId)?.focus();
    });
  }

  function onTabKeyDown(
    event: KeyboardEvent<HTMLElement> & { preventBaseUIHandler?: () => void },
    tab: TabItem,
    index: number,
  ) {
    if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventBaseUIHandler?.();
      event.preventDefault();
      const to = index + (event.key === "ArrowLeft" ? -1 : 1);
      if (to >= 0 && to < tabs.length) {
        onReorder(index, to);
        focusAfterReorder(tab.id);
      }
    } else if (event.key === "Delete") {
      event.preventDefault();
      onClose(tab.id);
      focusAfterClose(tab.id, (tabs[index + 1] ?? tabs[index - 1])?.id);
    } else if (event.key === "F2") {
      event.preventDefault();
      startRename(tab.id, event.currentTarget);
    }
  }

  function onDragStart(event: DragEvent<HTMLElement>, index: number) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
    setDrag({ from: index, over: index });
  }

  function onDragOver(event: DragEvent<HTMLElement>, index: number) {
    if (!drag) return;
    event.preventDefault();
    if (drag.over !== index) setDrag({ from: drag.from, over: index });
  }

  function onDrop(event: DragEvent<HTMLElement>, index: number) {
    if (!drag) return;
    event.preventDefault();
    if (drag.from !== index) onReorder(drag.from, index);
    setDrag(null);
  }

  return (
    <div
      ref={stripRef}
      className="relative flex items-stretch gap-1 border-b border-rule bg-paper px-2 pt-1.5"
    >
      <Tabs.Root value={activeId} onValueChange={(id) => onSelect(String(id))} className="min-w-0">
        <Tabs.List className="flex items-stretch overflow-x-auto">
          {tabs.map((tab, index) => {
            const dropTarget = drag !== null && drag.over === index && drag.from !== index;
            return (
              <div
                key={tab.id}
                draggable
                onDragStart={(event) => onDragStart(event, index)}
                onDragOver={(event) => onDragOver(event, index)}
                onDrop={(event) => onDrop(event, index)}
                onDragEnd={() => setDrag(null)}
                className={`flex shrink-0 rounded-t-control border-x border-t border-transparent has-[[aria-selected=true]]:border-rule has-[[aria-selected=true]]:bg-panel ${dropTarget ? "border-l-2 border-l-accent" : ""} ${drag?.from === index ? "opacity-50" : ""}`}
              >
                <Tabs.Tab
                  value={tab.id}
                  data-tab-id={tab.id}
                  aria-keyshortcuts="Delete F2 Alt+ArrowLeft Alt+ArrowRight"
                  aria-describedby={hintId}
                  onDoubleClick={(event) => startRename(tab.id, event.currentTarget)}
                  onKeyDown={(event) => onTabKeyDown(event, tab, index)}
                  className="flex h-8 max-w-52 items-center gap-2 border-b-2 border-transparent pl-3 pr-1.5 text-sm text-ink aria-selected:border-accent aria-selected:font-bold"
                >
                  {tab.dirty ? (
                    <>
                      <span aria-hidden className="size-2 shrink-0 rounded-full bg-ink" />
                      <span className="sr-only">unsaved</span>
                    </>
                  ) : null}
                  <span className="truncate">{tab.title}</span>
                  <span
                    aria-hidden
                    title={`Close ${tab.title}`}
                    onClick={(event: MouseEvent) => {
                      event.stopPropagation();
                      onClose(tab.id);
                    }}
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-rule/50 hover:text-ink"
                  >
                    <svg
                      viewBox="0 0 12 12"
                      className="size-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    >
                      <path d="m2.5 2.5 7 7m0-7-7 7" />
                    </svg>
                  </span>
                </Tabs.Tab>
              </div>
            );
          })}
        </Tabs.List>
      </Tabs.Root>
      <p id={hintId} className="sr-only">
        Press Delete to close, F2 to rename, Alt plus Left or Right Arrow to reorder.
      </p>
      {renaming && renamingTab ? (
        <div
          className="absolute bottom-1 z-10 flex h-8 items-center bg-panel px-1"
          style={{ left: renaming.left, width: renaming.width }}
        >
          <InlineRename
            value={renamingTab.title}
            ariaLabel={`Rename ${renamingTab.title}`}
            onCommit={(title) => {
              endRename(renaming.id);
              onRename(renaming.id, title);
            }}
            onCancel={() => endRename(renaming.id)}
            className="w-full"
          />
        </div>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label="New tab"
        onClick={onNew}
        className="self-center"
      >
        <span aria-hidden className="text-base leading-none">
          +
        </span>
      </Button>
    </div>
  );
}
