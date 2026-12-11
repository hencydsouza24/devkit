import { parse, stringify } from "lossless-json";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import {
  createJSONEditor,
  isTextContent,
  Mode,
  type Content,
  type JSONEditorPropsOptional,
  type JSONParser,
} from "vanilla-jsoneditor";
import { syncDecorations } from "./decoration-sync";
import "vanilla-jsoneditor/themes/jse-theme-dark.css";
import "./editor-theme.css";

export type JsonPath = string[];
export type EditorMode = "text" | "tree";

export interface JsonEditorHandle {
  expand(path: JsonPath): Promise<void>;
  scrollTo(path: JsonPath): Promise<void>;
  focus(): void;
}

export interface JsonEditorProps {
  text: string;
  mode: EditorMode;
  ariaLabel: string;
  onTextChange: (text: string) => void;
  onModeChange?: (mode: EditorMode) => void;
  readOnly?: boolean;
  decorate?: (path: JsonPath) => string | undefined;
  // Hosts bump decorationKey when the decoration result changes; a new
  // decorate identity alone never refreshes the tree.
  decorationKey?: string | number;
  ref?: Ref<JsonEditorHandle>;
}

type Engine = ReturnType<typeof createJSONEditor>;

const TREE_INDENT = 2;

const losslessParser: JSONParser = {
  parse: (text, reviver) =>
    parse(text, reviver as Parameters<typeof parse>[1], {
      onDuplicateKey: ({ newValue }) => newValue,
    }),
  stringify: (value, replacer, space) =>
    stringify(value, replacer as Parameters<typeof stringify>[1], space),
};

const engineModes: Record<EditorMode, Mode> = {
  text: Mode.text,
  tree: Mode.tree,
};

function contentToText(content: Content): string {
  if (isTextContent(content)) return content.text;
  return stringify(content.json, null, TREE_INDENT) ?? "";
}

interface Latest {
  text: string;
  mode: EditorMode;
  ariaLabel: string;
  readOnly: boolean;
  decorate: JsonEditorProps["decorate"];
  onTextChange: (text: string) => void;
  onModeChange: JsonEditorProps["onModeChange"];
}

function createEngine(
  host: HTMLElement,
  latest: { current: Latest },
  editorText: { current: string },
): Engine {
  const current = latest.current;
  editorText.current = current.text;
  return createJSONEditor({
    target: host,
    props: {
      content: { text: current.text },
      mode: engineModes[current.mode],
      readOnly: current.readOnly,
      ariaLabel: current.ariaLabel,
      parser: losslessParser,
      askToFormat: false,
      mainMenuBar: false,
      navigationBar: false,
      statusBar: true,
      onClassName: (path) => latest.current.decorate?.(path.map(String)),
      onChange: (content) => {
        const next = contentToText(content);
        editorText.current = next;
        latest.current.onTextChange(next);
      },
      onChangeMode: (next) => {
        if (next === Mode.text || next === Mode.tree) {
          latest.current.onModeChange?.(next);
        }
      },
    } satisfies JSONEditorPropsOptional,
  });
}

export function JsonEditor({
  text,
  mode,
  ariaLabel,
  onTextChange,
  onModeChange,
  readOnly = false,
  decorate,
  decorationKey,
  ref,
}: JsonEditorProps) {
  const target = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const editorText = useRef(text);
  const appliedDecorationKey = useRef(decorationKey);
  const latest = useRef<Latest>({
    text,
    mode,
    ariaLabel,
    readOnly,
    decorate,
    onTextChange,
    onModeChange,
  });

  useEffect(() => {
    latest.current = {
      text,
      mode,
      ariaLabel,
      readOnly,
      decorate,
      onTextChange,
      onModeChange,
    };
  });

  useEffect(() => {
    engine.current = createEngine(target.current!, latest, editorText);
    return () => {
      const instance = engine.current;
      engine.current = null;
      void instance?.destroy();
    };
  }, []);

  useEffect(() => {
    engine.current?.updateProps({
      mode: engineModes[mode],
      readOnly,
      ariaLabel,
    });
  }, [mode, readOnly, ariaLabel]);

  useEffect(() => {
    if (text === editorText.current) return;
    editorText.current = text;
    engine.current?.update({ text });
  }, [text]);

  useEffect(() => {
    if (appliedDecorationKey.current === decorationKey) return;
    appliedDecorationKey.current = decorationKey;
    const instance = engine.current;
    if (!instance) return;
    void syncDecorations(
      {
        isTree: () => latest.current.mode === "tree",
        isCurrent: () => engine.current === instance,
        setClassName: (onClassName) => instance.updateProps({ onClassName }),
        settle: () => instance.refresh(),
        rebuild: async () => {
          const host = target.current;
          if (!host) return;
          engine.current = null;
          await instance.destroy();
          if (target.current === host) engine.current = createEngine(host, latest, editorText);
        },
      },
      (path) => latest.current.decorate?.(path),
    );
  }, [decorationKey]);

  useImperativeHandle(ref, () => ({
    async expand(path) {
      engine.current?.expand(path);
      await engine.current?.refresh();
    },
    async scrollTo(path) {
      await engine.current?.scrollTo(path);
    },
    focus() {
      engine.current?.focus();
    },
  }));

  return <div ref={target} className="jse-theme-dark jse-theme-campus h-full" />;
}
