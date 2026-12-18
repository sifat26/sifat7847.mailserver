'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';
import VaultFileDropzone from './vault-file-dropzone';

export default function VaultAttachments({ onInsert }: { onInsert?: (text: string) => void }) {
  const [files, setFiles] = useState<{ id: string; size: number }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const uploading = useRef(false);
  const [progress, setProgress] = useState('');
  const refresh = useCallback(async () => {
    const response = await fetch('/api/vault-files', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setFiles(result.files); setError('');
  }, []);
  useEffect(() => { void refresh().catch(reason => setError(reason.message)); }, [refresh]);
  async function upload(batch: File[]) {
    if (uploading.current || !batch.length) return;
    uploading.current = true; setBusy(true); setError('');
    const failures: string[] = []; let completed = 0;
    for (const [index, file] of batch.entries()) {
      setProgress(`Uploading ${index + 1} of ${batch.length}: ${file.name}`);
      try {
        if (!file.size || file.size > 2000000) throw new Error('File must be between 1 byte and 2 MB.');
        const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('File could not be read.')); reader.readAsDataURL(file); });
        const response = await fetch('/api/vault-files', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MailMark-Request': '1' }, body: JSON.stringify({ name: file.name, base64 }) });
        const result = await response.json(); if (!response.ok) throw new Error(result.error);
        completed++;
      } catch (reason) { failures.push(`${file.name}: ${reason instanceof Error ? reason.message : 'Upload failed.'}`); }
    }
    try { await refresh(); } catch (reason) { failures.push(reason instanceof Error ? reason.message : 'Could not refresh files.'); }
    setError(failures.join('\n')); setProgress(`${completed} of ${batch.length} files uploaded.`); setBusy(false); uploading.current = false;
  }
  return <section className="mt-8 rounded-xl border border-dashed border-border bg-surface p-5" onDragOver={event => { event.preventDefault(); event.stopPropagation(); }} onDrop={event => { event.preventDefault(); event.stopPropagation(); void upload(Array.from(event.dataTransfer.files)); }}><h2 className="font-semibold">Private attachments</h2><p className="mt-1 text-sm text-muted-foreground">Store PDFs, images, and other files here. These stay as files; they do not become editable notes.</p><p className="mt-2 text-xs text-muted-foreground">Drop multiple files or choose files below. Maximum 2 MB each. Only your account can download them.</p>
    {error && <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p>}
    <p role="status" className="text-sm text-muted-foreground">{progress}</p>
    <div className="my-4"><VaultFileDropzone title="Drop attachments here" description="Keep PDFs, images, and other files alongside your notes." hint="Any file type · Multiple files · Up to 2 MB each" label="Upload vault attachments" busy={busy} onFiles={batch => void upload(batch)} /></div>
    {!files.length && !busy && <p className="rounded-lg bg-canvas p-3 text-sm text-muted-foreground">No attachments yet. Uploaded files will appear here.</p>}
    {files.length > 0 && <p className="mb-2 text-xs text-muted-foreground">Click a filename to download it.{onInsert ? ' Add to note inserts a download link into the open note.' : ' Open a note to insert file links into it.'}</p>}
    {files.map(file => <div key={file.id} className="flex flex-wrap items-center gap-2 border-t border-border py-3 text-sm"><a href={`/api/vault-files?id=${encodeURIComponent(file.id)}`} className="min-w-0 flex-1 break-all text-primary underline" title="Download attachment">{file.id.slice(37)}</a><span className="text-xs text-muted-foreground">{Math.max(1, Math.ceil(file.size / 1024))} KB</span>{onInsert && <Button variant="outline" onClick={() => onInsert(`\n[${file.id.slice(37).replace(/[\[\]\\]/g, '')}](/api/vault-files?id=${encodeURIComponent(file.id)})\n`)}>Add to note</Button>}<Button variant="ghost" className="text-destructive" aria-label={`Delete attachment ${file.id.slice(37)}`} disabled={busy} onClick={async () => {
      if (!window.confirm('Delete this attachment? Existing links will stop working.')) return;
      setBusy(true); try { const response = await fetch(`/api/vault-files?id=${encodeURIComponent(file.id)}`, { method: 'DELETE', headers: { 'X-MailMark-Request': '1' } }); if (!response.ok) throw new Error((await response.json()).error); await refresh(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Delete failed.'); } finally { setBusy(false); }
    }}>Delete</Button></div>)}
  </section>;
}
