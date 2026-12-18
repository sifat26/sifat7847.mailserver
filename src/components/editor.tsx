'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Eye, Link2, LoaderCircle, PenLine, Trash2, Unlink2 } from 'lucide-react';
import MarkdownView from './markdown-view';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { StudioDocument } from '@/lib/documents';
import type { EditorHandle } from './source-editor';
import type { Layout, Theme } from '@/store/use-studio-store';

const SourceEditor = dynamic(() => import('./source-editor'), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center gap-2 text-[11.5px] text-muted-foreground"><LoaderCircle className="spinning size-3.5" />Loading editor…</div>,
});

export default function Editor({
  value, preview, theme, layout, syncScroll, overLimit,
  onChange, onToggleTask, onNotice, onOpenDocument, onClear, onImport, onSyncScroll, editorRef, previewRef,
}: {
  value: string;
  preview: StudioDocument;
  theme: Theme;
  layout: Layout;
  syncScroll: boolean;
  overLimit: boolean;
  onChange: (value: string) => void;
  onOpenDocument?: (id: string) => void;
  onToggleTask: (index: number) => void;
  onNotice: (message: string, error?: boolean) => void;
  onClear: () => void;
  onImport: (file: File | undefined) => void;
  onSyncScroll: (enabled: boolean) => void;
  editorRef: RefObject<EditorHandle | null>;
  previewRef: RefObject<HTMLDivElement | null>;
}) {
  const [ratio, setRatio] = useState(49);
  const [dragging, setDragging] = useState(false);
  const workbench = useRef<HTMLDivElement>(null);
  const sourceScroll = useRef<HTMLElement>(null);
  const previewScroll = previewRef;
  const lock = useRef<'source' | 'preview' | null>(null);

  const sync = useCallback((from: 'source' | 'preview') => {
    if (!syncScroll || layout !== 'split') return;
    if (lock.current && lock.current !== from) return;
    const a = from === 'source' ? sourceScroll.current : previewScroll.current;
    const b = from === 'source' ? previewScroll.current : sourceScroll.current;
    if (!a || !b) return;
    const maxA = a.scrollHeight - a.clientHeight;
    const maxB = b.scrollHeight - b.clientHeight;
    if (maxA <= 0 || maxB <= 0) return;
    lock.current = from;
    b.scrollTop = (a.scrollTop / maxA) * maxB;
    window.requestAnimationFrame(() => { lock.current = null; });
  }, [syncScroll, layout, previewScroll]);

  const syncSource = useCallback(() => sync('source'), [sync]);

  useEffect(() => {
    const node = previewScroll.current;
    if (!node) return;
    const handler = () => sync('preview');
    node.addEventListener('scroll', handler, { passive: true });
    return () => node.removeEventListener('scroll', handler);
  }, [sync, previewScroll]);

  const empty = !preview.markdown.trim();

  return <div ref={workbench}
    className={cn('grid h-full min-h-0', dragging && 'select-none')}
    style={layout === 'split' ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 5px minmax(0, ${100 - ratio}fr)` } : { gridTemplateColumns: 'minmax(0, 1fr)' }}
    onDragOver={(event) => event.preventDefault()}
    onDrop={(event) => { event.preventDefault(); onImport(event.dataTransfer.files[0]); }}>

    {layout !== 'preview' && <section aria-label="Markdown source" className="relative flex min-h-0 min-w-0 flex-col bg-surface">
      <div className="pointer-events-none absolute top-2 right-2 z-10 flex items-center gap-1">
        <span className="pointer-events-auto rounded border border-border bg-surface/85 px-1 py-px font-mono text-[9px] text-faint backdrop-blur-sm">MD</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label="Clear Markdown editor" onClick={onClear}
              className="pointer-events-auto bg-surface/85 backdrop-blur-sm"><Trash2 className="size-3" /></Button>
          </TooltipTrigger>
          <TooltipContent>Clear editor</TooltipContent>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <SourceEditor value={value} onChange={onChange} theme={theme} editorRef={editorRef} scrollRef={sourceScroll} onScroll={syncSource} />
      </div>
    </section>}

    {layout === 'split' && <div role="separator" aria-label="Resize editor and preview" aria-orientation="vertical"
      aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(ratio)} tabIndex={0}
      className="group relative cursor-col-resize bg-border transition-colors duration-150 ease-snappy hover:bg-primary/40 focus-visible:bg-primary/40 focus-visible:outline-none"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          setRatio((current) => Math.max(25, Math.min(75, current + (event.key === 'ArrowLeft' ? -2 : 2))));
        }
      }}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragging(true); }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const bounds = workbench.current?.getBoundingClientRect();
        if (bounds) setRatio(Math.max(25, Math.min(75, ((event.clientX - bounds.left) / bounds.width) * 100)));
      }}
      onPointerUp={(event) => { event.currentTarget.releasePointerCapture(event.pointerId); setDragging(false); }} />}

    {layout !== 'source' && <section aria-label="Live preview" className="relative flex min-h-0 min-w-0 flex-col bg-canvas">
      <div className="pointer-events-none absolute top-2 right-2 z-10 flex items-center gap-1">
        <span className="pointer-events-auto flex items-center gap-1 rounded-full border border-border bg-surface/85 px-1.5 py-0.5 text-[9.5px] font-medium text-muted-foreground backdrop-blur-sm">
          <span className="size-1 rounded-full bg-success" style={{ animation: 'pulse-dot 2.4s ease-in-out infinite' }} />Live
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" aria-label={syncScroll ? 'Turn off scroll sync' : 'Turn on scroll sync'} aria-pressed={syncScroll} onClick={() => onSyncScroll(!syncScroll)}
              className={cn('pointer-events-auto grid size-6 place-items-center rounded border border-border bg-surface/85 backdrop-blur-sm transition-colors duration-150 ease-snappy',
                syncScroll ? 'text-primary' : 'text-faint hover:text-foreground')}>
              {syncScroll ? <Link2 className="size-3" /> : <Unlink2 className="size-3" />}
            </button>
          </TooltipTrigger>
          <TooltipContent>{syncScroll ? 'Scroll sync on' : 'Scroll sync off'}</TooltipContent>
        </Tooltip>
      </div>
      <div ref={previewScroll} className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-6 py-6">
          {empty ? <div className="flex h-full min-h-[16rem] flex-col items-center justify-center gap-2 text-center">
            <PenLine className="size-6 text-faint" />
            <h2 className="text-[13px] font-semibold tracking-[-0.02em]">Every idea starts somewhere.</h2>
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">Write a heading, a sentence, or a list.<br />Your document takes shape right here.</p>
          </div> : <MarkdownView document={preview} theme={theme} onToggleTask={onToggleTask} onNotice={onNotice} onOpenDocument={onOpenDocument} />}
        </div>
      </div>
      {overLimit && <div role="alert" className="flex shrink-0 items-center gap-2 border-t border-destructive/25 bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">
        <Eye className="size-3 shrink-0" />Over the 100,000 character limit — export before sharing.
      </div>}
    </section>}
  </div>;
}
