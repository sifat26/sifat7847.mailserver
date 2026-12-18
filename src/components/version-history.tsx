'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import type { Draft } from '@/store/use-studio-store';

export default function VersionHistory({ document: doc, saved, onClose, onSave, onRestore, onCopy }: {
  document: Draft; saved: boolean; onClose: () => void; onSave: () => void;
  onRestore: (id: string) => void; onCopy: (markdown: string, title: string) => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  const versions = doc.versions || [];
  const selected = versions.find(version => version.id === selectedId) || versions[0];
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-3xl">
      <DialogHeader><DialogTitle>Version history</DialogTitle><DialogDescription>Recover an earlier draft of “{doc.title}”. Versions stay in this browser. Up to 20 recent versions are kept, within a 500,000-character history limit per document.</DialogDescription></DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Earlier text is captured as you edit, at most once a minute. Save a version before a big change.</p>
        <Button size="sm" onClick={onSave}>Save current version</Button>
      </div>
      {!saved && <p role="alert" className="text-sm text-destructive">Browser storage is full or unavailable. Download your current document before continuing; history may not survive a reload.</p>}
      {selected ? <div className="grid min-h-0 gap-3 sm:grid-cols-[190px_1fr]">
        <div className="max-h-44 space-y-1 overflow-y-auto sm:max-h-80" role="group" aria-label="Saved versions">
          {versions.map(version => <button key={version.id} type="button" aria-pressed={selected.id === version.id}
            onClick={() => { setSelectedId(version.id); setConfirmation(false); }}
            className={`w-full rounded-md border p-2 text-left text-xs ${selected.id === version.id ? 'border-accent-line bg-accent-soft text-primary' : 'border-border hover:bg-elevated'}`}>
            <span className="block font-medium">{new Date(version.savedAt).toLocaleString()}</span>
            <span className="mt-1 block text-muted-foreground">{version.reason === 'manual' ? 'Saved by you' : version.reason === 'before-restore' ? 'Before restore' : 'Automatic backup'} · {version.markdown.length.toLocaleString()} characters</span>
          </button>)}
        </div>
        <div className="min-w-0 space-y-2">
          <h2 className="truncate text-sm font-medium">{selected.title}</h2>
          <pre aria-label="Version preview" className="max-h-72 min-h-32 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-canvas p-3 font-mono text-xs leading-relaxed">{selected.markdown || '(Empty document)'}</pre>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onCopy(selected.markdown, selected.title)}>Open as new document</Button>
            <Button size="sm" onClick={() => setConfirmation(true)} disabled={selected.markdown === doc.markdown && selected.title === doc.title}>Restore this version</Button>
          </div>
          {confirmation && <div className="space-y-2 rounded-md border border-accent-line bg-accent-soft p-3">
            <p className="text-xs">Replace the current text and title? Your current draft will be kept in history so you can restore it again.</p>
            <div className="flex gap-2"><Button size="sm" onClick={() => { onRestore(selected.id); setConfirmation(false); }}>Confirm restore</Button><Button size="sm" variant="ghost" onClick={() => setConfirmation(false)}>Cancel</Button></div>
          </div>}
        </div>
      </div> : <div className="rounded-md border border-dashed border-border p-8 text-center">
        <h2 className="text-sm font-medium">Your history starts here</h2>
        <p className="mt-2 text-xs text-muted-foreground">Save your first version now, or start editing to capture the previous text automatically.</p>
      </div>}
    </DialogContent>
  </Dialog>;
}
