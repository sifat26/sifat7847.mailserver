'use client';

import { useRef, useState } from 'react';
import { FileUp, LoaderCircle, UploadCloud } from 'lucide-react';
import { Button } from './ui/button';

export default function VaultFileDropzone({ title, description, hint, accept, label, busy, onFiles }: {
  title: string; description: string; hint: string; accept?: string; label: string;
  busy: boolean; onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  return <div aria-busy={busy} className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${dragging ? 'border-primary bg-accent-soft' : 'border-border bg-canvas hover:border-primary/50'}`}
    onDragEnter={event => { event.preventDefault(); event.stopPropagation(); depth.current++; setDragging(true); }}
    onDragOver={event => { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = busy ? 'none' : 'copy'; }}
    onDragLeave={event => { event.preventDefault(); event.stopPropagation(); if (--depth.current <= 0) { depth.current = 0; setDragging(false); } }}
    onDrop={event => { event.preventDefault(); event.stopPropagation(); depth.current = 0; setDragging(false); if (!busy) onFiles(Array.from(event.dataTransfer.files)); }}>
    <span className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-accent-soft text-primary">{busy ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : <UploadCloud aria-hidden className="size-5" />}</span>
    <p className="text-sm font-semibold">{dragging ? 'Release to add your files' : title}</p>
    <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>
    <Button variant="secondary" className="mt-4" disabled={busy} onClick={() => input.current?.click()}><FileUp aria-hidden className="size-4" />{busy ? 'Processing files...' : 'Browse files'}</Button>
    <input ref={input} type="file" multiple accept={accept} aria-label={label} disabled={busy} className="sr-only" onChange={event => { const files = Array.from(event.target.files || []); event.target.value = ''; onFiles(files); }} />
    <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
  </div>;
}
