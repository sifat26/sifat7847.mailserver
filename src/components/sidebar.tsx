'use client';

import WorkspaceLibrary from './workspace-library';
import Link from 'next/link';
import {
  BookOpen, FilePlus2, FolderOpen, Mail, PenLine, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { OutlineItem } from '@/lib/markdown';
import type { View } from '@/store/use-studio-store';

const navItems: { id: View; title: string; icon: typeof PenLine; hint: string }[] = [
  { id: 'files', title: 'My files', icon: FolderOpen, hint: 'Local documents and Google Drive' },
  { id: 'markdown', title: 'Editor', icon: PenLine, hint: 'Write and preview' },
  { id: 'reader', title: 'Reader', icon: BookOpen, hint: 'Distraction-free reading' },
  { id: 'email', title: 'Email studio', icon: Mail, hint: 'Compose and send' },
];

function relativeTime(timestamp: number): string {
  const seconds = Math.round((Date.now() - timestamp) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function Sidebar({
  view, outline, activeHeading, saved, savedAt, onSelect, onCreate, onHistory, onNavigate, onJump, onClose, saveStatus, onNotice,
}: {
  view: View;
  outline: OutlineItem[];
  activeHeading: string;
  saved: boolean;
  saveStatus: 'saving' | 'saved' | 'error';
  onNotice: (message: string, error?: boolean) => void;
  savedAt: number;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onHistory: (id: string) => void;
  onNavigate: (view: View) => void;
  onJump: (id: string) => void;
  onClose: () => void;
}) {
  return <div className="flex h-full min-h-0 flex-col">
    <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-border px-3">
      <a href="/" onClick={(event) => { event.preventDefault(); onNavigate('markdown'); }}
        className="flex min-w-0 items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground"><PenLine className="size-3.5" /></span>
        <span className="flex min-w-0 flex-col leading-none">
          <span className="truncate text-[12.5px] font-semibold tracking-[-0.02em]">MailMark</span>
          <span className="mt-[3px] text-[8.5px] font-semibold tracking-[0.18em] text-faint">STUDIO</span>
        </span>
      </a>
      <button type="button" onClick={onClose} aria-label="Close navigation"
        className="ml-auto grid size-6 place-items-center rounded-md text-muted-foreground transition-colors duration-150 ease-snappy hover:bg-elevated hover:text-foreground md:hidden">
        <X className="size-3.5" />
      </button>
    </div>

    <div className="px-2 pt-2.5">
      <Button variant="secondary" size="sm" className="w-full justify-start" onClick={onCreate}>
        <FilePlus2 className="size-3.5" />New document
      </Button>
    </div>

    <nav aria-label="Workspace" className="mt-3 flex flex-col gap-px px-2">
      <Link href="/vault" className="flex min-h-9 items-center gap-2 rounded-md px-2 py-2 text-[13px] font-medium text-primary"><FolderOpen className="size-4" />Private vault</Link>
      {navItems.map(({ id, title, icon: Icon, hint }) => <Tooltip key={id}>
        <TooltipTrigger asChild>
          <button type="button" onClick={() => onNavigate(id)} aria-label={title} aria-current={view === id ? 'page' : undefined}
            className={cn('group flex min-h-11 items-center gap-2 rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors duration-150 ease-snappy',
              view === id ? 'bg-accent-soft text-primary' : 'text-muted-foreground hover:bg-elevated hover:text-foreground')}>
            <Icon className="size-4 shrink-0" /><span className="min-w-0 text-left"><span className="block truncate">{title}</span></span>
            {view === id && <span className="ml-auto size-1 rounded-full bg-primary" />}
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">{hint}</TooltipContent>
      </Tooltip>)}
    </nav>

    <div className="mt-4 flex min-h-0 flex-1 flex-col">
      <WorkspaceLibrary onSelect={onSelect} onHistory={onHistory} onNotice={onNotice} />

      {(view === 'markdown' || view === 'reader') && <details className="shrink-0 border-t border-border">
        <summary className="cursor-pointer px-3 py-2.5 text-xs text-muted-foreground">In this document · {outline.length}</summary>
        <div className="max-h-40 min-h-0 shrink-0 overflow-y-auto px-2 pb-2">
          {outline.length ? <nav aria-label="Document outline" className="flex flex-col gap-px">
            {outline.map((heading) => <button key={heading.id} type="button" onClick={() => onJump(heading.id)}
              aria-current={activeHeading === heading.id ? 'location' : undefined}
              className={cn('truncate rounded-md py-1 pr-2 text-left text-[11.5px] transition-colors duration-150 ease-snappy',
                heading.level === 1 ? 'pl-2 font-medium' : heading.level === 2 ? 'pl-4' : 'pl-6',
                activeHeading === heading.id ? 'bg-accent-soft text-primary' : 'text-muted-foreground hover:bg-elevated hover:text-foreground')}>
              {heading.text}
            </button>)}
          </nav> : <p className="px-2 text-[11px] leading-relaxed text-faint">Headings appear here as your document takes shape.</p>}
        </div>
      </details>}
    </div>

    <div className="shrink-0 border-t border-border p-2">
      <nav aria-label="Legal information" className="flex items-center gap-3 px-1.5 pb-1.5 text-[10px] text-faint">
        <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="py-1 transition-colors hover:text-primary">Privacy</Link>
        <Link href="/terms" target="_blank" rel="noopener noreferrer" className="py-1 transition-colors hover:text-primary">Terms</Link>
        <a href="mailto:sifatict26@gmail.com" className="ml-auto inline-flex items-center gap-1 transition-colors hover:text-primary">
          <Mail className="size-3" />Contact
        </a>
      </nav>
      <Tooltip>
        <TooltipTrigger asChild>
          <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-md px-1.5 py-1.5">
            <span className={cn('size-1.5 shrink-0 rounded-full', saved ? 'bg-success' : 'bg-destructive')}
              style={saved ? { animation: 'pulse-dot 2.4s ease-in-out infinite' } : undefined} />
            <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{saveStatus === 'saving' ? 'Saving…' : saved ? 'Saved on this device' : 'Save failed'}</span>
            <span className="shrink-0 font-mono text-[9.5px] text-faint">{saved ? relativeTime(savedAt) : '—'}</span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="max-w-[15rem]">
          {saveStatus === 'saving' ? 'Saving your latest edits on this device…' : saved ? 'Drafts and version history are saved in this browser. Snapshot links contain a separate copy; Drive uploads happen only when you choose a file.' : 'Browser storage failed. Use Retry save or Backup workspace to keep your work.'}
        </TooltipContent>
      </Tooltip>
    </div>
  </div>;
}

export { relativeTime };
