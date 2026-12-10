import { useEffect, useImperativeHandle, useReducer, useRef, useState } from "react";
import { syncDecorations } from "@/tools/json-editor/editor/decoration-sync";
import type { JsonEditorProps } from "@/tools/json-editor/editor/json-editor";

type ClassName = (path: string[]) => string | undefined;

function leafPaths(value: unknown, path: string[] = []): string[][] {
  if (typeof value !== "object" || value === null) return [path];
  const entries = Object.entries(value);
  return [path, ...entries.flatMap(([key, child]) => leafPaths(child, [...path, key]))];
}

function collect(text: string, classFor: ClassName | undefined): Record<string, string> {
  const classes: Record<string, string> = {};
  if (!classFor || text.length > 100_000) return classes;
  try {
    for (const path of leafPaths(JSON.parse(text))) {
      const name = classFor(path);
      if (name) classes[path.join("/") || "(root)"] = name;
    }
  } catch {
    // Not JSON: the real engine shows no tree either.
  }
  return classes;
}

/**
 * A textarea with the engine's props, so these stories never load the real engine. It models
 * the engine's contract for decorations, including its quirk: the tree draws with the current
 * `decorate` when it mounts and whenever text changes, and re-reads it on a `decorationKey`
 * change through the adapter's own `syncDecorations`, except that a tree mounted right after
 * text-mode edits ignores that update until it is rebuilt. Decorated paths are listed under
 * the textarea, tree mode only.
 */
export function FakeEditor({
  text,
  mode,
  ariaLabel,
  readOnly,
  onTextChange,
  decorate,
  decorationKey,
  ref,
}: JsonEditorProps) {
  const large = text.length > 100_000;
  const latest = useRef({ text, mode, decorate });
  const view = useRef({ classes: {} as Record<string, string>, ignoresUpdates: false, editedAsText: false });
  const appliedKey = useRef(decorationKey);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [scrolledTo, setScrolledTo] = useState<string | null>(null);

  useEffect(() => {
    latest.current = { text, mode, decorate };
  });

  useEffect(() => {
    if (mode !== "tree") return;
    view.current.ignoresUpdates = view.current.editedAsText;
    view.current.editedAsText = false;
  }, [mode]);

  useEffect(() => {
    if (mode !== "tree") return;
    view.current.classes = collect(text, latest.current.decorate);
    redraw();
  }, [mode, text]);

  useEffect(() => {
    if (appliedKey.current === decorationKey) return;
    appliedKey.current = decorationKey;
    void syncDecorations(
      {
        isTree: () => latest.current.mode === "tree",
        isCurrent: () => true,
        setClassName: (onClassName) => {
          if (view.current.ignoresUpdates) return;
          view.current.classes = collect(latest.current.text, (path) => onClassName(path));
          redraw();
        },
        settle: async () => {},
        rebuild: async () => {
          view.current.ignoresUpdates = false;
          view.current.classes = collect(latest.current.text, latest.current.decorate);
          redraw();
        },
      },
      (path) => latest.current.decorate?.(path),
    );
  }, [decorationKey]);

  useImperativeHandle(ref, () => ({
    expand: async () => {},
    scrollTo: async (path) => setScrolledTo(path.join("/") || "(root)"),
    focus: () => {},
  }));

  const shown = mode === "tree" ? Object.entries(view.current.classes) : [];
  return (
    <div className="flex h-full flex-col">
      <textarea
        aria-label={ariaLabel}
        data-mode={mode}
        readOnly={readOnly || large}
        value={large ? `(${text.length} characters)` : text}
        onChange={(event) => {
          if (mode === "text") view.current.editedAsText = true;
          onTextChange(event.target.value);
        }}
        className="min-h-0 w-full flex-1 resize-none bg-panel p-3 font-mono text-sm text-ink"
      />
      <ul aria-label={`${ariaLabel} highlights`} className="font-mono text-xs text-ink">
        {shown.map(([path, name]) => (
          <li key={path} className={name}>
            {name}: {path}
          </li>
        ))}
      </ul>
      {scrolledTo ? <p className="text-xs text-ink-muted">Scrolled to {scrolledTo}</p> : null}
    </div>
  );
}
