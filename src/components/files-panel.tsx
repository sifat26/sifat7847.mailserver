'use client';

import { useState, type ReactNode } from 'react';
import { ArrowRight, Cloud, FilePlus2, FileText, FolderOpen, HardDrive, Search, Upload } from 'lucide-react';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';
import type { Draft } from '@/store/use-studio-store';

export type FileLocation = 'local' | 'drive';

export default function FilesPanel({ documents, activeId, location, onLocation, onImport, onCreate, onOpen, drive }: {
  documents: Draft[];
  activeId: string;
  location: FileLocation;
  onLocation: (location: FileLocation) => void;
  onImport: () => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
  drive: ReactNode;
}) {
  const [search, setSearch] = useState('');
  const visible = documents.filter(doc => doc.title.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><FolderOpen className="size-6 text-primary" />My files</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">Find your imported documents, continue writing, or browse your Google Drive.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onCreate}><FilePlus2 className="size-4" />New document</Button>
          <Button onClick={onImport}><Upload className="size-4" />Import Markdown</Button>
        </div>
      </header>

      <div role="group" aria-label="File location" className="flex flex-wrap gap-2 border-b border-border pb-4">
        <Button variant={location === 'local' ? 'secondary' : 'ghost'} aria-pressed={location === 'local'} onClick={() => onLocation('local')}>
          <HardDrive className="size-4" />On this device<span className="rounded bg-canvas px-1.5 text-xs">{documents.length}</span>
        </Button>
        <Button variant={location === 'drive' ? 'secondary' : 'ghost'} aria-pressed={location === 'drive'} onClick={() => onLocation('drive')}>
          <Cloud className="size-4" />Google Drive
        </Button>
      </div>

      {location === 'drive' ? drive : <section aria-label="Local files" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Documents on this device</h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">Markdown and text imports appear here as separate documents, using their filenames. Saved in this browser; download important work for backup.</p>
          </div>
          <label className="relative block w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 size-3.5 text-muted-foreground" />
            <input type="search" aria-label="Search local files" placeholder="Search files..." value={search} onChange={event => setSearch(event.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm outline-none focus:border-primary" />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map(doc => <article key={doc.id} aria-label={doc.title}
            className={cn('flex min-w-0 flex-col gap-3 rounded-xl border bg-surface p-4', doc.id === activeId ? 'border-accent-line' : 'border-border')}>
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-9 place-items-center rounded-lg bg-elevated text-muted-foreground"><FileText className="size-4" /></span>
              {doc.id === activeId && <span className="rounded bg-elevated px-2 py-1 text-[10px] text-muted-foreground">Current document</span>}
            </div>
            <h3 className="break-words text-sm font-semibold">{doc.title}</h3>
            <p className="line-clamp-2 min-h-10 break-words text-xs leading-5 text-muted-foreground">{doc.markdown.trim().replace(/\s+/g, ' ').slice(0, 160) || 'Empty document. Open it to start writing.'}</p>
            {doc.share && <a href={`/s/${doc.share.id}#owner=${doc.share.ownerToken}`} className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
              <Cloud className="size-3.5" />Open shared document
            </a>}
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
              <time dateTime={new Date(doc.updatedAt).toISOString()} className="text-[11px] text-muted-foreground">{new Date(doc.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time>
              <Button size="sm" variant="secondary" aria-label={`Open ${doc.title}`} onClick={() => onOpen(doc.id)}>Open<ArrowRight className="size-3.5" /></Button>
            </div>
          </article>)}
        </div>
        {!visible.length && <div role="status" className="rounded-xl border border-dashed border-border p-8 text-center">
          <p className="text-sm text-muted-foreground">{search.trim() ? 'No files match your search.' : 'Import a Markdown or text file to get started.'}</p>
          {search.trim() && <Button variant="ghost" className="mt-2" onClick={() => setSearch('')}>Clear search</Button>}
        </div>}
      </section>}
    </div>
  </div>;
}
