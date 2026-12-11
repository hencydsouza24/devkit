import { Button } from "@/ui/atoms/button/button";
import { Panel } from "@/ui/molecules/panel/panel";

export function WorkspaceEmpty({ onNewTab, onOpenFile }: { onNewTab(): void; onOpenFile(): void }) {
  return (
    <Panel title="JSON Editor" className="min-w-0 flex-1">
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-sm text-ink-muted">No tabs open.</p>
        <div className="flex items-center gap-3">
          <Button size="sm" onClick={onNewTab}>
            New tab
          </Button>
          <Button variant="secondary" size="sm" onClick={onOpenFile}>
            Open file…
          </Button>
        </div>
      </div>
    </Panel>
  );
}
