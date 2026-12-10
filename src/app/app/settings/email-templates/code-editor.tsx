"use client";

import { html } from "@codemirror/lang-html";
import { EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, placeholder as cmPlaceholder } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { useEffect, useRef } from "react";
import { cx } from "@/utils/cx";

export type CodeEditorHandle = { insertAtCursor: (text: string) => void; focus: () => void };

/**
 * A real code editor (CodeMirror 6) for the template HTML: syntax colours, line numbers, bracket
 * matching, search and undo. Controlled from outside: when `value` changes from somewhere other
 * than typing (switching email, restoring a version) the document is replaced.
 */
export function CodeEditor({ value, onChange, onReady, className, label }: { value: string; onChange: (next: string) => void; onReady?: (handle: CodeEditorHandle) => void; className?: string; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          html({ autoCloseTags: true }),
          oneDark,
          EditorView.lineWrapping,
          cmPlaceholder("Paste your email HTML here"),
          EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "false" }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
          EditorView.theme({
            "&": { height: "100%", fontSize: "13px" },
            ".cm-scroller": { fontFamily: "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)", lineHeight: "1.6" },
          }),
        ],
      }),
    });
    view.current = v;
    onReady?.({
      insertAtCursor: (text) => {
        const sel = v.state.selection.main;
        v.dispatch({ changes: { from: sel.from, to: sel.to, insert: text }, selection: { anchor: sel.from + text.length } });
        v.focus();
      },
      focus: () => v.focus(),
    });
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is created once; later `value` changes are applied by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  return <div ref={host} className={cx("overflow-hidden rounded-[10px] border border-line-strong bg-inverse [&_.cm-editor]:h-full [&_.cm-editor.cm-focused]:outline-none", className)} />;
}
