import { useState } from "react";
import { formatSize } from "@/lib/files/format-size";
import { byteLength } from "@/lib/files/size";
import { lineCount, lineLabel } from "@/tools/compare/logic/line-count";
import { Button } from "@/ui/atoms/button/button";
import { InlineRename } from "@/ui/molecules/inline-rename/inline-rename";

export interface SideHeaderProps {
  label: string;
  text: string;
  onRename(label: string): void;
  onOpenFile(): void;
  onClear(): void;
}

/** Name, size and file actions of one side. */
export function SideHeader({ label, text, onRename, onOpenFile, onClear }: SideHeaderProps) {
  const [renaming, setRenaming] = useState(false);
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
      {renaming ? (
        <InlineRename
          value={label}
          ariaLabel={`Name of ${label}`}
          onCommit={(name) => {
            setRenaming(false);
            onRename(name);
          }}
          onCancel={() => setRenaming(false)}
          className="flex-1"
        />
      ) : (
        <button
          type="button"
          aria-label={`Rename ${label}`}
          title="Rename"
          onClick={() => setRenaming(true)}
          className="truncate rounded-control text-sm font-bold text-ink hover:underline"
        >
          {label}
        </button>
      )}
      <span className="whitespace-nowrap text-xs text-ink-muted">
        {lineLabel(lineCount(text))} · {formatSize(byteLength(text))}
      </span>
      <span className="ml-auto flex gap-2">
        <Button variant="secondary" size="sm" aria-label={`Open file into ${label}`} onClick={onOpenFile}>
          Open file…
        </Button>
        <Button variant="ghost" size="sm" aria-label={`Clear ${label}`} disabled={text === ""} onClick={onClear}>
          Clear
        </Button>
      </span>
    </div>
  );
}
