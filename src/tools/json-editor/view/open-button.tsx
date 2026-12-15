import { Menu } from "@base-ui/react/menu";
import { baseName } from "@/tools/json-editor/file-actions";
import { Button } from "@/ui/atoms/button/button";

export interface OpenButtonProps {
  recentFiles: readonly string[];
  disabled?: boolean;
  onOpen(): void;
  onOpenRecent(path: string): void;
}

export function OpenButton({ recentFiles, disabled, onOpen, onOpenRecent }: OpenButtonProps) {
  return (
    <div className="inline-flex">
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={onOpen}
        className="rounded-r-none"
      >
        Open
      </Button>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              aria-label="Recent files"
              className="rounded-l-none border-l-0 px-1.5"
            />
          }
        >
          <svg
            aria-hidden
            viewBox="0 0 12 12"
            className="size-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
          </svg>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="start" sideOffset={4}>
            <Menu.Popup className="max-w-96 rounded-control border border-rule bg-panel p-1 transition-opacity duration-100 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0">
              {recentFiles.length === 0 ? (
                <p className="px-3 py-1.5 text-sm text-ink-muted">No recent files</p>
              ) : (
                recentFiles.map((path) => (
                  <Menu.Item
                    key={path}
                    onClick={() => onOpenRecent(path)}
                    className="flex cursor-default flex-col rounded-control px-3 py-1.5 text-sm text-ink data-[highlighted]:bg-paper"
                  >
                    <span className="font-medium">{baseName(path)}</span>
                    <span className="truncate font-mono text-xs text-ink-muted">{path}</span>
                  </Menu.Item>
                ))
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
