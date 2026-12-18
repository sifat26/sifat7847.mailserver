'use client';

import { useImperativeHandle, useMemo, useRef, type Ref, type RefObject } from 'react';
import CodeMirror, { EditorView, type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { html } from '@codemirror/lang-html';

export type FormatAction = 'bold' | 'italic' | 'strike' | 'heading' | 'quote' | 'list' | 'ordered' | 'task' | 'link' | 'image' | 'code' | 'math' | 'table' | 'rule';
export interface EditorHandle { format: (action: FormatAction) => void; insert: (text: string) => void; focus: () => void }

export default function SourceEditor({ value, onChange, theme, language = 'markdown', editorRef, scrollRef, onScroll }: {
  value: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
  language?: 'markdown' | 'html';
  editorRef?: Ref<EditorHandle>;
  scrollRef?: RefObject<HTMLElement | null>;
  onScroll?: () => void;
}) {
  const ref = useRef<ReactCodeMirrorRef>(null);
  const extensions = useMemo(() => [language === 'markdown' ? markdown() : html(), EditorView.lineWrapping, EditorView.theme({
    '&': { background: 'transparent', color: 'var(--text)', fontSize: '13px', height: '100%' },
    '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.75', fontVariantLigatures: 'contextual', overflow: 'auto' },
    '.cm-content': { padding: '24px 12px', minHeight: '100%' },
    '.cm-gutters': { background: 'transparent', color: 'var(--text-faint)', border: 'none', paddingLeft: '8px' },
    '.cm-activeLine, .cm-activeLineGutter': { background: 'var(--editor-line)' },
    '.cm-cursor': { borderLeftColor: 'var(--accent)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--selection)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-foldGutter': { width: '10px' },
  }, { dark: theme === 'dark' }), EditorView.domEventHandlers({ scroll: () => { onScroll?.(); } })], [language, theme, onScroll]);

  useImperativeHandle(editorRef, () => ({
    focus: () => ref.current?.view?.focus(),
    insert: (text) => {
      const view = ref.current?.view;
      if (!view) return;
      const { from, to } = view.state.selection.main;
      view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
      view.focus();
    },
    format: (action) => {
      const view = ref.current?.view;
      if (!view) return;
      const selection = view.state.selection.main;
      const selected = view.state.sliceDoc(selection.from, selection.to);
      const prefixes: Partial<Record<FormatAction, string>> = { heading: '## ', quote: '> ', list: '- ', ordered: '1. ', task: '- [ ] ' };
      const prefix = prefixes[action];
      if (prefix) {
        const from = view.state.doc.lineAt(selection.from).from;
        const to = view.state.doc.lineAt(selection.to > selection.from ? selection.to - 1 : selection.to).to;
        const insert = view.state.sliceDoc(from, to).split('\n').map((line) => prefix + line).join('\n');
        view.dispatch({ changes: { from, to, insert }, selection: { anchor: from, head: from + insert.length }, scrollIntoView: true });
      } else {
        const formats: Partial<Record<FormatAction, [string, string, string]>> = {
          bold: ['**', '**', 'bold text'], italic: ['*', '*', 'italic text'], strike: ['~~', '~~', 'text'],
          link: ['[', '](https://example.com)', 'link text'], image: ['![', '](https://example.com/image.png)', 'Image description'],
          code: ['\n```javascript\n', '\n```\n', '// Your code here'], math: ['\n$$\n', '\n$$\n', 'E = mc^2'],
          table: ['\n', '\n', '| Column | Column |\n| --- | --- |\n| Value | Value |'], rule: ['\n', '\n', '---'],
        };
        const [before, after, placeholder] = formats[action] || ['', '', ''];
        const text = selected || placeholder;
        view.dispatch({ changes: { from: selection.from, to: selection.to, insert: before + text + after }, selection: { anchor: selection.from + before.length, head: selection.from + before.length + text.length }, scrollIntoView: true });
      }
      view.focus();
    },
  }), []);

  return <CodeMirror ref={ref} className="h-full" value={value} onChange={onChange} extensions={extensions} theme={theme} height="100%" placeholder={language === 'markdown' ? '# Start with an idea...' : '<!-- Your email HTML -->'} basicSetup={{ highlightActiveLine: true, foldGutter: true, autocompletion: false }} onCreateEditor={(view) => {
    view.contentDOM.setAttribute('aria-label', language === 'markdown' ? 'Markdown source' : 'Email HTML source');
    if (scrollRef) scrollRef.current = view.scrollDOM;
  }} />;
}
