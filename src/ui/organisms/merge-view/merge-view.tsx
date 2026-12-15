import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { defaultKeymap, history, historyKeymap, invertedEffects } from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import { search, searchKeymap } from "@codemirror/search";
import {
  MergeView as CodeMirrorMergeView,
  getChunks,
  getOriginalDoc,
  originalDocChangeEffect,
  unifiedMergeView,
  updateOriginalDoc,
  Change,
} from "@codemirror/merge";
import { Annotation, ChangeSet, Compartment, EditorState, Text, Transaction, type Extension } from "@codemirror/state";
import { EditorView, highlightActiveLine, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { textChanges } from "@/lib/text-diff/text-diff-changes";
import { keptHistory, keepHistory } from "@/ui/organisms/merge-view/merge-history";
import { jsonHighlight, looksLikeJson } from "@/ui/organisms/merge-view/merge-view-language";
import { mergeViewTheme } from "@/ui/organisms/merge-view/merge-view-theme";
import type { TextDiffToolbarOptions } from "@/ui/organisms/merge-view/text-diff-toolbar";

/** Marks a transaction that mirrors a prop, so it is not reported back as an edit. */
const External = Annotation.define<boolean>();
const REBUILD_DELAY_MS = 200;
/** Past this the editors stay usable but nothing is highlighted. */
const MAX_DIFF_CHARS = 10 * 1024 * 1024;
const COLLAPSE = { margin: 3, minSize: 4 };
const APP_KEYS = new Set(["Alt-ArrowUp", "Alt-ArrowDown", "Mod-Enter"]);

export interface MergeViewHandle {
  next(): void;
  previous(): void;
}

export interface MergeViewProps {
  left: string;
  right: string;
  onLeftChange(text: string): void;
  onRightChange(text: string): void;
  leftLabel: string;
  rightLabel: string;
  /** Editors sharing a key get their undo history back after being rebuilt or reopened. */
  historyKey?: string;
  options: TextDiffToolbarOptions;
  /** For text derived from something else: select and copy, but no edits and no copy arrows. */
  readOnly?: boolean;
  ref?: Ref<MergeViewHandle>;
  /** The change that next/previous landed on. */
  onPosition?(position: { index: number; total: number } | null): void;
}

interface Editors {
  split: CodeMirrorMergeView | null;
  /** The left editor; in unified layout there is none, the original lives inside `b`. */
  a: EditorView | null;
  b: EditorView;
}

/** CodeMirror holds LF only: give a CRLF document its line endings back. */
function withEol(doc: Text, previous: string): string {
  return doc.sliceString(0, doc.length, previous.includes("\r\n") ? "\r\n" : "\n");
}

const asDoc = (text: string) => Text.of(text.split(/\r\n|\r|\n/));

/** The single module that knows about the merge editor library. */
export function MergeView(props: MergeViewProps) {
  const { left, right, options, leftLabel, rightLabel, historyKey, readOnly = false, ref } = props;
  const isJson = looksLikeJson(left) || looksLikeJson(right);
  const { layout, wrap, hideUnchanged, ignoreWhitespace, ignoreCase, precision } = options;
  const host = useRef<HTMLDivElement>(null);
  const editors = useRef<Editors | null>(null);
  const latest = useRef(props);
  const active = useRef<number | null>(null);
  const language = useRef(new Compartment());
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Split and unified record different things, so each keeps its own history.
    const key = historyKey === undefined ? undefined : `${historyKey}:${layout}`;
    const diffConfig = () => ({
      override: (a: string, b: string) =>
        a.length + b.length > MAX_DIFF_CHARS
          ? []
          : textChanges(a, b, { ignoreWhitespace, ignoreCase, precision }).map(
              (c) => new Change(c.fromA, c.toA, c.fromB, c.toB),
            ),
    });

    const moved = () => {
      active.current = null;
      latest.current.onPosition?.(null);
    };

    function rebuild() {
      const current = editors.current;
      if (!current) return;
      if (current.split) {
        current.split.reconfigure({ diffConfig: diffConfig() });
        return;
      }
      // Replacing the original with itself makes the unified view diff the whole text again.
      const original = getOriginalDoc(current.b.state);
      const changes = ChangeSet.of({ from: 0, to: original.length, insert: original }, original.length);
      current.b.dispatch({
        effects: originalDocChangeEffect(current.b.state, changes),
        annotations: [External.of(true), Transaction.addToHistory.of(false)],
      });
    }

    const listen = (side: "left" | "right") =>
      EditorView.updateListener.of((update) => {
        if (layout === "unified" && side === "right") {
          const original = getOriginalDoc(update.state);
          if (original !== getOriginalDoc(update.startState) && !update.transactions.some((t) => t.annotation(External))) {
            moved();
            latest.current.onLeftChange(withEol(original, latest.current.left));
          }
        }
        if (!update.docChanged || update.transactions.some((t) => t.annotation(External))) return;
        moved();
        if (side === "left") latest.current.onLeftChange(withEol(update.state.doc, latest.current.left));
        else latest.current.onRightChange(withEol(update.state.doc, latest.current.right));
        // With whitespace ignored, unchanged lines differ in length, which the library's
        // incremental update does not allow for: rebuild the chunks once typing pauses.
        if (ignoreWhitespace) {
          clearTimeout(timer);
          timer = setTimeout(rebuild, REBUILD_DELAY_MS);
        }
      });

    const extensions = (side: "left" | "right", label: string): Extension[] => [
      lineNumbers(),
      history(),
      keptHistory(key, side, side === "left" ? latest.current.left : latest.current.right),
      language.current.of(looksLikeJson(latest.current.left) || looksLikeJson(latest.current.right) ? json() : []),
      jsonHighlight,
      highlightActiveLine(),
      // Cmd+F finds in the pane you are typing in; F3 / Cmd+G step through matches.
      search({ top: true }),
      keymap.of([...defaultKeymap.filter((k) => !APP_KEYS.has(k.key ?? "")), ...searchKeymap, ...historyKeymap]),
      placeholder(`Paste or type ${label.toLowerCase()} text…`),
      EditorView.contentAttributes.of({ "aria-label": `${label} text` }),
      mergeViewTheme,
      wrap ? EditorView.lineWrapping : [],
      listen(side),
      EditorState.readOnly.of(readOnly),
    ];

    const button = (label: string, text: string, run: (event: MouseEvent) => void) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className =
        "static! w-auto! rounded-tag border! border-rule! bg-panel! px-1.5! text-xs text-ink hover:border-accent! hover:text-accent";
      element.setAttribute("aria-label", label);
      element.title = label;
      element.textContent = text;
      element.onmousedown = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      element.onclick = run;
      return element;
    };

    if (layout === "unified") {
      const b = new EditorView({
        parent,
        doc: asDoc(latest.current.right),
        extensions: [
          extensions("right", latest.current.rightLabel),
          // "Keep new" changes only the original, which history would not otherwise undo.
          invertedEffects.of((transaction) =>
            transaction.effects
              .filter((effect) => effect.is(updateOriginalDoc))
              .map((effect) => {
                const before = getOriginalDoc(transaction.startState);
                return updateOriginalDoc.of({ doc: before, changes: effect.value.changes.invert(before) });
              }),
          ),
          unifiedMergeView({
            original: asDoc(latest.current.left),
            diffConfig: diffConfig(),
            collapseUnchanged: hideUnchanged ? COLLAPSE : undefined,
            mergeControls: readOnly ? false : (type, action) => {
              const toLeft = type === "accept";
              const label = toLeft ? "Keep new" : "Restore old";
              const element = button(label, label, () => {});
              const run = (event: MouseEvent) => {
                action(event);
                editors.current?.b.focus();
              };
              element.onmousedown = run;
              element.onclick = (event) => {
                if (event.detail === 0) run(event);
              };
              return element;
            },
          }),
        ],
      });
      b.dom.style.height = "100%";
      editors.current = { split: null, a: null, b };
    } else {
      /** Copies one change across; an ordinary edit, so undo works in the editor it wrote to. */
      const copy = (to: "left" | "right", index: number) => {
        const view = editors.current?.split;
        const chunk = view?.chunks[index];
        if (!view || !chunk) return;
        const [source, target, from, until, targetFrom, targetTo] =
          to === "left"
            ? [view.b, view.a, chunk.fromB, chunk.toB, chunk.fromA, chunk.toA]
            : [view.a, view.b, chunk.fromA, chunk.toA, chunk.fromB, chunk.toB];
        let insert = source.state.sliceDoc(from, Math.max(from, until - 1));
        if (from !== until && targetTo <= target.state.doc.length) insert += "\n";
        target.dispatch({
          changes: { from: targetFrom, to: Math.min(target.state.doc.length, targetTo), insert },
          userEvent: "revert",
        });
        // So that Cmd+Z right after the click undoes it.
        target.focus();
      };
      const split = new CodeMirrorMergeView({
        parent,
        a: { doc: asDoc(latest.current.left), extensions: extensions("left", latest.current.leftLabel) },
        b: { doc: asDoc(latest.current.right), extensions: extensions("right", latest.current.rightLabel) },
        diffConfig: diffConfig(),
        collapseUnchanged: hideUnchanged ? COLLAPSE : undefined,
        revertControls: readOnly ? undefined : "a-to-b",
        renderRevertControl: () => {
          const group = document.createElement("div");
          // The library positions each control by `top`, so the group has to be out of flow.
          group.className = "absolute left-1/2 flex -translate-x-1/2 gap-0.5";
          group.onmousedown = (event) => event.stopPropagation();
          const index = () => Number(group.dataset.chunk);
          group.append(
            button("Copy change to left", "←", () => copy("left", index())),
            button("Copy change to right", "→", () => copy("right", index())),
          );
          return group;
        },
      });
      split.dom.style.height = "100%";
      split.dom.style.overflow = "auto";
      const controls = split.dom.querySelector<HTMLElement>(".cm-merge-revert");
      if (controls) controls.style.width = "4rem";
      editors.current = { split, a: split.a, b: split.b };
    }

    return () => {
      clearTimeout(timer);
      const open = editors.current;
      if (open) keepHistory(key, open.a, open.b);
      if (editors.current?.split) editors.current.split.destroy();
      else editors.current?.b.destroy();
      editors.current = null;
      moved();
    };
  }, [layout, wrap, hideUnchanged, ignoreWhitespace, ignoreCase, precision, leftLabel, rightLabel, historyKey, readOnly]);

  useEffect(() => {
    const current = editors.current;
    if (!current) return;
    const sync = (view: EditorView, text: string) => {
      const next = asDoc(text);
      if (view.state.doc.eq(next)) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
        annotations: External.of(true),
      });
    };
    if (current.a) sync(current.a, left);
    else {
      const original = getOriginalDoc(current.b.state);
      const next = asDoc(left);
      if (!original.eq(next)) {
        const changes = ChangeSet.of({ from: 0, to: original.length, insert: next }, original.length);
        current.b.dispatch({
          effects: originalDocChangeEffect(current.b.state, changes),
          annotations: External.of(true),
        });
      }
    }
    sync(current.b, right);
  }, [left, right]);

  useEffect(() => {
    for (const view of [editors.current?.a, editors.current?.b]) {
      view?.dispatch({ effects: language.current.reconfigure(isJson ? json() : []) });
    }
  }, [isJson]);

  useImperativeHandle(ref, () => {
    function step(delta: 1 | -1) {
      const view = editors.current?.b;
      const chunks = view && getChunks(view.state)?.chunks;
      if (!view || !chunks?.length) return;
      const total = chunks.length;
      const from = active.current ?? (delta === 1 ? -1 : 0);
      const index = (from + delta + total) % total;
      active.current = index;
      const at = Math.min(chunks[index].fromB, view.state.doc.length);
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
      latest.current.onPosition?.({ index, total });
    }
    return { next: () => step(1), previous: () => step(-1) };
  }, []);

  return (
    <div
      ref={host}
      role="region"
      aria-label="Text differences"
      className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-panel border border-rule"
    />
  );
}
