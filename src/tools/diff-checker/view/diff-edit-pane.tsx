import { byteLength } from "@/lib/files/size";
import { formatSize } from "@/lib/files/format-size";
import { Button } from "@/ui/atoms/button/button";
import { Textarea } from "@/ui/atoms/textarea/textarea";
import { Panel } from "@/ui/molecules/panel/panel";

export function lineCount(text: string): number {
  if (text === "") return 0;
  return text.split(/\r\n|\n|\r/).length;
}

export interface DiffEditPaneProps {
  label: string;
  text: string;
  onChange(text: string): void;
  onOpenFile(): void;
  onClear(): void;
}

export function DiffEditPane({ label, text, onChange, onOpenFile, onClear }: DiffEditPaneProps) {
  return (
    <Panel
      title={label}
      meta={`${lineCount(text)} lines · ${formatSize(byteLength(text))}`}
      className="min-w-0 flex-1"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center gap-2 border-b border-rule bg-panel px-3 py-2">
          <Button variant="secondary" size="sm" onClick={onOpenFile}>
            Open file…
          </Button>
          <Button variant="ghost" size="sm" disabled={text === ""} onClick={onClear}>
            Clear
          </Button>
        </div>
        <Textarea
          aria-label={`${label} text`}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          placeholder={`Paste or open ${label.toLowerCase()} text…`}
        />
      </div>
    </Panel>
  );
}
