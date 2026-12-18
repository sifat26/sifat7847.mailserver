'use client';

import { useEffect, useMemo, useState } from 'react';
import hljs from 'highlight.js';
import MarkdownView from './markdown-view';
import { Button } from './ui/button';
import { errorMessage, documentFromMarkdown } from '@/lib/documents';
import { formatCode, formatterParser } from '@/lib/format-code';
import type { DriveFile } from '@/lib/google-drive';

export interface FilePreview { file: DriveFile; url: string; blob: Blob; text?: string }

function isolatedHtml(html: string): string {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'"><style>body{font:16px/1.6 Arial,sans-serif;color:#18181b;background:white;padding:24px;overflow-wrap:anywhere}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px}</style></head><body>${html}</body></html>`;
}

export default function DriveFileViewer({ preview, onClose, onImport }: { preview: FilePreview; onClose: () => void; onImport: (text: string) => void }) {
  const [source, setSource] = useState(preview.text ?? '');
  const [mode, setMode] = useState<'preview' | 'source'>('preview');
  const [converted, setConverted] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(100);
  const extension = preview.file.name.split('.').pop()?.toLowerCase() || '';
  const markdown = ['md', 'markdown'].includes(extension);
  const html = ['html', 'htm'].includes(extension);
  const word = extension === 'docx';
  const pdf = preview.blob.type === 'application/pdf' || preview.file.mimeType === 'application/pdf';
  const parser = formatterParser(preview.file.name);
  const highlight = useMemo(() => {
    const aliases: Record<string, string> = { ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', md: 'markdown', htm: 'html', yml: 'yaml', scss: 'scss' };
    const language = aliases[extension] || extension;
    return source.length <= 200000 && hljs.getLanguage(language) ? hljs.highlight(source, { language, ignoreIllegals: true }).value : '';
  }, [source, extension]);

  useEffect(() => {
    if (!word) return;
    let active = true;
    setBusy(true);
    void import('mammoth').then(async mammoth => {
      const result = await mammoth.convertToHtml({ arrayBuffer: await preview.blob.arrayBuffer() }, { externalFileAccess: false });
      if (active) { setConverted(result.value); if (result.messages.length) setError('Some Word formatting could not be reproduced. Download the original for full fidelity.'); }
    }).catch(reason => { if (active) setError(`Word preview failed: ${errorMessage(reason)}`); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [word, preview.blob]);

  async function format() {
    setBusy(true); setError('');
    try { setSource(await formatCode(source, preview.file.name)); setMode('source'); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  function downloadFormatted() {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = preview.file.name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="space-y-3 border-t border-border pt-3" aria-label="Drive file preview">
    <div className="flex flex-wrap items-center gap-2"><h2 className="min-w-0 flex-1 break-all font-medium">{preview.file.name}</h2><Button size="sm" variant="ghost" onClick={onClose}>Close preview</Button></div>
    <div className="flex flex-wrap gap-2">
      {(markdown || html) && <><Button size="sm" variant={mode === 'preview' ? 'secondary' : 'ghost'} onClick={() => setMode('preview')}>Preview</Button><Button size="sm" variant={mode === 'source' ? 'secondary' : 'ghost'} onClick={() => setMode('source')}>Source</Button></>}
      {preview.text !== undefined && parser && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void format()}>Format with Prettier</Button>}
      {preview.text !== undefined && <Button size="sm" variant="ghost" onClick={async () => { try { await navigator.clipboard.writeText(source); } catch (reason) { setError(errorMessage(reason)); } }}>Copy source</Button>}
      <label className="ml-auto flex items-center gap-2 text-xs">Zoom<select aria-label="Preview zoom" value={zoom} onChange={event => setZoom(Number(event.target.value))} className="rounded bg-elevated p-1">{[75, 100, 125, 150].map(value => <option key={value} value={value}>{value}%</option>)}</select></label>
    </div>
    {busy && <p role="status" className="text-sm">Preparing file...</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="max-h-[60vh] min-h-40 overflow-auto rounded-md border border-border bg-canvas" style={{ fontSize: `${zoom}%` }}>
      {pdf ? <iframe title={`PDF preview: ${preview.file.name}`} src={`${preview.url}#toolbar=1&zoom=${zoom}`} className="h-[55vh] w-full bg-white" />
        : word && converted ? <iframe title={`Word preview: ${preview.file.name}`} srcDoc={isolatedHtml(converted)} sandbox="" referrerPolicy="no-referrer" className="h-[55vh] w-full bg-white" />
          : html && mode === 'preview' ? <iframe title={`HTML preview: ${preview.file.name}`} srcDoc={isolatedHtml(source)} sandbox="" referrerPolicy="no-referrer" className="h-[55vh] w-full bg-white" />
            : markdown && mode === 'preview' ? <div className="p-5"><MarkdownView document={documentFromMarkdown(source)} theme="light" /></div>
              : preview.text !== undefined ? <pre className="overflow-auto p-4 font-mono text-[0.85em] leading-7">{highlight ? <code dangerouslySetInnerHTML={{ __html: highlight }} /> : <code>{source}</code>}</pre>
                : ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'].includes(preview.file.mimeType)
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={preview.url} alt={preview.file.name} style={{ width: `${zoom}%` }} className="mx-auto object-contain" />
                  : preview.file.mimeType.startsWith('audio/') ? <audio controls src={preview.url} className="m-4" />
                    : preview.file.mimeType.startsWith('video/') ? <video controls src={preview.url} className="max-h-[55vh] w-full" />
                      : !busy && <p className="p-5 text-sm text-muted-foreground">{extension === 'doc' ? 'Legacy .doc files need Google Drive or Word. Save as .docx to preview here.' : 'This file type cannot be rendered here.'} Download the file or open it in Drive.</p>}
    </div>
    <p className="text-xs text-muted-foreground">Preview and formatting do not change your Drive file. HTML scripts and remote resources are blocked. PDF controls depend on your browser.</p>
    <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" asChild><a href={preview.url} download={pdf && preview.file.mimeType.startsWith('application/vnd.google-apps.') ? `${preview.file.name}.pdf` : preview.file.name}>Download original</a></Button>
      {source !== preview.text && preview.text !== undefined && <Button size="sm" variant="secondary" onClick={downloadFormatted}>Download formatted copy</Button>}
      {preview.text !== undefined && ['md', 'markdown', 'txt'].includes(extension) && source.length <= 100000 && <Button size="sm" onClick={() => onImport(source)}>Import as new document</Button>}
    </div>
  </section>;
}
