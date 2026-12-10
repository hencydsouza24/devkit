import { Panel } from "@/ui/panel/panel";

export default function JsonEditorTool() {
  return (
    <div className="flex min-h-0 flex-1 p-5">
      <Panel title="JSON editor" className="flex-1">
        <p className="p-4 text-sm text-ink-muted">Paste or drop JSON here.</p>
      </Panel>
    </div>
  );
}
