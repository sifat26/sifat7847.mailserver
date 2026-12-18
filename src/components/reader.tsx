'use client';

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { ArrowRight, BookOpen, CircleAlert, LoaderCircle, LockKeyhole, Maximize2, Minus, PenLine, Plus, Printer } from 'lucide-react';
import MarkdownView from './markdown-view';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { StudioDocument } from '@/lib/documents';
import type { ReaderFont, ReaderWidth, Theme } from '@/store/use-studio-store';

const widths: { id: ReaderWidth; label: string; className: string }[] = [
  { id: 'comfortable', label: 'Comfortable', className: 'max-w-[68ch]' },
  { id: 'wide', label: 'Wide', className: 'max-w-[86ch]' },
  { id: 'full', label: 'Full', className: 'max-w-none' },
];

export default function Reader({
  document: doc, theme, loading, error, font, width, size, shared, scrollRef, label,
  onFont, onWidth, onSize, onRetry, onOpenWorkspace, onEditCopy, onPrint, onNotice,
}: {
  document: StudioDocument | null;
  theme: Theme;
  loading: boolean;
  error: string;
  font: ReaderFont;
  width: ReaderWidth;
  size: number;
  shared: boolean;
  label?: string;
  scrollRef?: RefObject<HTMLDivElement | null>;
  onFont: (font: ReaderFont) => void;
  onWidth: (width: ReaderWidth) => void;
  onSize: (size: number) => void;
  onRetry: () => void;
  onOpenWorkspace: () => void;
  onEditCopy: () => void;
  onPrint: () => void;
  onNotice: (message: string, error?: boolean) => void;
}) {
  const local = useRef<HTMLDivElement>(null);
  const scroller = scrollRef || local;
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const update = () => {
      const max = node.scrollHeight - node.clientHeight;
      setProgress(max > 0 ? Math.min(1, node.scrollTop / max) : 0);
    };
    update();
    node.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      node.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [scroller, doc, loading, error]);

  if (loading) return <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
    <LoaderCircle className="spinning size-5 text-muted-foreground" />
    <h2 className="text-[13px] font-semibold">Opening your document</h2>
    <p className="text-[11.5px] text-muted-foreground">Getting the original content ready to read.</p>
  </div>;

  if (error) return <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-20 text-center">
    <span className="grid size-10 place-items-center rounded-full bg-destructive/10 text-destructive"><CircleAlert className="size-4.5" /></span>
    <span className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">Document unavailable</span>
    <h2 className="text-[15px] font-semibold tracking-[-0.02em]">This link could not be opened.</h2>
    <p className="text-[12px] leading-relaxed text-muted-foreground">{error}</p>
    <div className="mt-1 flex gap-2">
      <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
      <Button size="sm" onClick={onOpenWorkspace}>Open your workspace<ArrowRight className="size-3.5" /></Button>
    </div>
  </div>;

  const empty = !doc || (!doc.markdown.trim() && !doc.html.trim());

  return <div className="relative flex h-full min-h-0 flex-col">
    <div className="absolute inset-x-0 top-0 z-10 h-0.5 bg-transparent" aria-hidden>
      <div className="h-full bg-primary transition-[width] duration-100 ease-out" style={{ width: `${progress * 100}%` }} />
    </div>

    <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
      <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <BookOpen className="size-3.5" />{label || (shared ? 'Shared snapshot' : 'Your current draft')}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <div role="group" aria-label="Reading font" className="flex items-center gap-0.5 rounded-md bg-elevated p-0.5">
          {(['sans', 'serif'] as const).map((option) => <button key={option} type="button" onClick={() => onFont(option)} aria-pressed={font === option}
            className={cn('h-6 rounded px-2 text-[11px] font-medium capitalize transition-colors duration-150 ease-snappy',
              font === option ? 'bg-surface text-foreground' : 'text-muted-foreground hover:text-foreground')}>{option}</button>)}
        </div>
        <div role="group" aria-label="Reading width" className="hidden items-center gap-0.5 rounded-md bg-elevated p-0.5 sm:flex">
          {widths.map((option) => <button key={option.id} type="button" onClick={() => onWidth(option.id)} aria-pressed={width === option.id}
            className={cn('h-6 rounded px-2 text-[11px] font-medium transition-colors duration-150 ease-snappy',
              width === option.id ? 'bg-surface text-foreground' : 'text-muted-foreground hover:text-foreground')}>{option.label}</button>)}
        </div>
        <span className="mx-0.5 h-4 w-px bg-border" />
        <Button variant="ghost" size="icon-xs" aria-label="Decrease text size" onClick={() => onSize(size - 1)}><Minus className="size-3" /></Button>
        <span className="w-6 text-center font-mono text-[10px] text-faint">{size}</span>
        <Button variant="ghost" size="icon-xs" aria-label="Increase text size" onClick={() => onSize(size + 1)}><Plus className="size-3" /></Button>
        <span className="mx-0.5 h-4 w-px bg-border" />
        <Button variant="ghost" size="icon-xs" aria-label="Print or save as PDF" onClick={onPrint}><Printer className="size-3.5" /></Button>
        <Button variant="ghost" size="icon-xs" aria-label="Toggle full screen" onClick={async () => {
          try {
            if (window.document.fullscreenElement) await window.document.exitFullscreen();
            else await window.document.documentElement.requestFullscreen();
          } catch (error) { onNotice(error instanceof Error ? error.message : 'Full screen is unavailable.', true); }
        }}><Maximize2 className="size-3.5" /></Button>
      </div>
    </div>

    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
      <article style={{ '--reader-size': `${size}px` } as CSSProperties}
        className={cn('reader-paper mx-auto px-6 py-10', font === 'serif' ? 'font-serif' : 'font-sans', widths.find((item) => item.id === width)?.className)}>
        {empty ? <div className="flex flex-col items-center gap-2 py-24 text-center">
          <PenLine className="size-5 text-faint" />
          <h2 className="text-[13px] font-semibold">A fresh page is waiting</h2>
          <p className="text-[11.5px] text-muted-foreground">Write something in the editor, then come back to read it here.</p>
        </div> : <MarkdownView document={doc} theme={theme} onNotice={onNotice} />}
      </article>

      {doc?.markdown && <div className="mx-auto flex max-w-[68ch] items-center justify-between gap-3 border-t border-border px-6 py-3">
        <span className="flex items-center gap-1.5 text-[11px] text-faint"><LockKeyhole className="size-3" />Your draft is kept separately from this view.</span>
        <Button variant="secondary" size="xs" onClick={onEditCopy}>Edit a copy<PenLine className="size-3" /></Button>
      </div>}
    </div>
  </div>;
}
