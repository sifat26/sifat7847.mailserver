'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, Braces, Check, Columns2, Command, Download, Eye, FilePlus2, FileText, FolderOpen, Mail, Maximize2, Moon, PenLine,
  Quote, Sigma, Sun, Table2, Workflow, History, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Draft, Layout, Theme, View } from '@/store/use-studio-store';
import type { DocumentAction } from '@/lib/document-export';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export interface PaletteAction {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: LucideIcon;
  run: () => void;
}

export default function CommandPalette({
  open, onClose, documents, activeId, view, layout, theme, zen,
  onView, onLayout, onTheme, onZen, onSelectDocument, onCreateDocument, onInsert, onExport, onHistory,
}: {
  open: boolean;
  onClose: () => void;
  documents: Draft[];
  activeId: string;
  view: View;
  layout: Layout;
  theme: Theme;
  zen: boolean;
  onView: (view: View) => void;
  onLayout: (layout: Layout) => void;
  onTheme: (theme: Theme) => void;
  onZen: () => void;
  onSelectDocument: (id: string) => void;
  onCreateDocument: () => void;
  onInsert: (block: string) => void;
  onExport: (action: DocumentAction) => void;
  onHistory: () => void;
}) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const actions = useMemo<PaletteAction[]>(() => {
    const items: PaletteAction[] = [
      { id: 'view-files', label: 'Go to My files', group: 'Navigate', icon: FolderOpen, hint: 'Imports and Drive', run: () => onView('files') },
      { id: 'view-editor', label: 'Go to Editor', group: 'Navigate', icon: PenLine, hint: 'Write', run: () => onView('markdown') },
      { id: 'view-reader', label: 'Go to Reader', group: 'Navigate', icon: BookOpen, hint: 'Read', run: () => onView('reader') },
      { id: 'view-email', label: 'Go to Email studio', group: 'Navigate', icon: Mail, hint: 'Send', run: () => onView('email') },
      { id: 'layout-source', label: 'Layout: Write', group: 'Layout', icon: Braces, run: () => onLayout('source') },
      { id: 'layout-split', label: 'Layout: Side by side', group: 'Layout', icon: Columns2, run: () => onLayout('split') },
      { id: 'layout-preview', label: 'Layout: Preview only', group: 'Layout', icon: Eye, run: () => onLayout('preview') },
      { id: 'theme', label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`, group: 'Appearance', icon: theme === 'dark' ? Sun : Moon, run: () => onTheme(theme === 'dark' ? 'light' : 'dark') },
      { id: 'zen', label: zen ? 'Exit Zen mode' : 'Enter Zen mode', group: 'Appearance', icon: Maximize2, hint: '⌘\\', run: onZen },
      { id: 'doc-new', label: 'New document', group: 'Documents', icon: FilePlus2, run: onCreateDocument },
      { id: 'insert-table', label: 'Insert table', group: 'Insert', icon: Table2, run: () => onInsert('\n| Column | Column |\n| --- | --- |\n| Value | Value |\n') },
      { id: 'insert-callout', label: 'Insert callout', group: 'Insert', icon: Quote, run: () => onInsert('\n> **Note**\n> Add your callout text here.\n') },
      { id: 'insert-mermaid', label: 'Insert Mermaid flowchart', group: 'Insert', icon: Workflow, run: () => onInsert('\n```mermaid\nflowchart LR\n  Start[Start] --> Step[Next step]\n  Step --> Done[Done]\n```\n') },
      { id: 'insert-math', label: 'Insert KaTeX block', group: 'Insert', icon: Sigma, run: () => onInsert('\n$$\nE = mc^2\n$$\n') },
      { id: 'export-pdf', label: 'Export as PDF', group: 'Export', icon: Download, hint: '.pdf', run: () => onExport('pdf') },
      { id: 'export-docx', label: 'Export as Word', group: 'Export', icon: FileText, hint: '.docx', run: () => onExport('docx') },
      { id: 'export-md', label: 'Export as Markdown', group: 'Export', icon: Braces, hint: '.md', run: () => onExport('markdown') },
      { id: 'export-html', label: 'Export as HTML', group: 'Export', icon: FileText, hint: '.html', run: () => onExport('html') },
    ];

    if (view === 'markdown') items.push({ id: 'history', label: 'Version history', group: 'Documents', icon: History, run: onHistory });
    for (const doc of documents) {
      items.push({
        id: `doc-${doc.id}`,
        label: doc.title,
        group: 'Switch document',
        icon: doc.id === activeId ? Check : FileText,
        run: () => onSelectDocument(doc.id),
      });
    }

    return view === 'files' ? items.filter(action => !['Layout', 'Insert', 'Export'].includes(action.group)) : items;
  }, [documents, activeId, view, layout, theme, zen, onView, onLayout, onTheme, onZen, onCreateDocument, onSelectDocument, onInsert, onExport, onHistory]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return actions;
    return actions.filter((action) => `${action.label} ${action.group} ${action.hint || ''}`.toLowerCase().includes(needle));
  }, [actions, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setCursor(0);
    }
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const element = list.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`);
    element?.scrollIntoView({ block: 'nearest' });
  }, [cursor, open]);

  function run(action: PaletteAction | undefined) {
    if (!action) return;
    onClose();
    action.run();
  }

  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogContent aria-describedby={undefined}
      onOpenAutoFocus={() => { returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
      onCloseAutoFocus={(event) => { event.preventDefault(); if (returnFocus.current?.isConnected) returnFocus.current.focus(); }}
      className="top-[12vh] max-w-[34rem] -translate-y-0 gap-0 overflow-hidden p-0 [&>button:last-child]:hidden">
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Command className="size-3.5 shrink-0 text-faint" />
        <input value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setCursor((value) => Math.max(0, Math.min(results.length - 1, value + 1))); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor((value) => Math.max(0, value - 1)); }
            else if (event.key === 'Enter') { event.preventDefault(); run(results[cursor]); }
            else if (event.key === 'Escape') { event.preventDefault(); onClose(); }
          }}
          placeholder="Search commands, documents, and exports…" aria-label="Search commands"
          className="h-11 min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint" />
        <kbd className="shrink-0 rounded border border-border px-1 py-px font-mono text-[9.5px] text-faint">ESC</kbd>
      </div>

      <div ref={list} className="max-h-[min(24rem,50vh)] overflow-y-auto p-1.5">
        {results.length ? results.map((action, index) => {
          const Icon = action.icon;
          const showGroup = index === 0 || results[index - 1].group !== action.group;
          return <div key={action.id}>
            {showGroup && <div className="px-2 pt-2 pb-1 text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">{action.group}</div>}
            <button type="button" data-index={index} onMouseEnter={() => setCursor(index)} onClick={() => run(action)}
              className={cn('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors duration-150 ease-snappy',
                index === cursor ? 'bg-accent-soft text-foreground' : 'text-muted-foreground')}>
              <Icon className={cn('size-3.5 shrink-0', index === cursor ? 'text-primary' : 'text-faint')} />
              <span className="min-w-0 flex-1 truncate">{action.label}</span>
              {action.hint && <span className="shrink-0 font-mono text-[9.5px] text-faint">{action.hint}</span>}
            </button>
          </div>;
        }) : <p className="px-3 py-6 text-center text-[12px] text-faint">No commands match “{query}”.</p>}
      </div>
    </DialogContent>
  </Dialog>;
}
