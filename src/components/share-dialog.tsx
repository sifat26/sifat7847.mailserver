'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, LoaderCircle, QrCode, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { encryptSnapshot, isEncryptedSnapshot } from '@/lib/encrypted-snapshots';
import { createSnapshot, errorMessage } from '@/lib/documents';

export default function ShareDialog({ url: originalUrl, markdown, onClose }: { url: string | null; markdown: string; onClose: () => void }) {
  const [protectedLink, setProtectedLink] = useState(() => Boolean(originalUrl && isEncryptedSnapshot(originalUrl)));
  const [password, setPassword] = useState('');
  const [encryptedUrl, setEncryptedUrl] = useState(() => originalUrl && isEncryptedSnapshot(originalUrl) ? originalUrl : '');
  const [busy, setBusy] = useState(false);
  const [encryptionError, setEncryptionError] = useState('');
  const generation = useRef(0);
  const url = protectedLink ? encryptedUrl : originalUrl && (isEncryptedSnapshot(originalUrl) ? createSnapshot(markdown, originalUrl) : originalUrl);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');
  const [qr, setQr] = useState('');
  const [showQr, setShowQr] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    generation.current++;
    const encrypted = Boolean(originalUrl && isEncryptedSnapshot(originalUrl));
    setProtectedLink(encrypted); setPassword(''); setEncryptedUrl(encrypted ? originalUrl! : ''); setBusy(false); setEncryptionError('');
  }, [originalUrl]);

  async function protect() {
    const current = ++generation.current;
    setBusy(true); setEncryptionError('');
    try {
      const result = await encryptSnapshot(markdown, password, originalUrl!);
      if (current === generation.current) { setEncryptedUrl(result); setPassword(''); }
    } catch (error) { if (current === generation.current) setEncryptionError(errorMessage(error)); }
    finally { if (current === generation.current) setBusy(false); }
  }

  useEffect(() => {
    setCopied(false);
    setMessage('');
    setQr('');
    setShowQr(false);
    if (!url) return;
    if (url.length > 1800) {
      setMessage('This link is long because it carries the whole document. Some chat apps shorten long links — send it as plain text if it breaks.');
      return;
    }
    let active = true;
    import('qrcode')
      .then(({ toDataURL }) => toDataURL(url, { width: 1024, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#09090b', light: '#ffffff' } }))
      .then((data) => { if (active) setQr(data); })
      .catch((error: unknown) => { console.warn('QR code could not be generated:', error); if (active) setMessage('A QR code could not be generated. Copy the snapshot link instead.'); });
    return () => { active = false; };
  }, [url]);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setMessage(protectedLink ? 'Encrypted link copied. Send the password separately.' : 'Link copied. Anyone with it can read this exact snapshot.');
      setTimeout(() => setCopied(false), 2400);
    } catch (error) {
      console.warn('Clipboard unavailable:', error);
      field.current?.focus();
      field.current?.select();
      setMessage('Copy is blocked in this browser. The link is selected — press Ctrl+C or ⌘C.');
    }
  }

  return <Dialog open={Boolean(originalUrl)} onOpenChange={(open) => { if (!open) { generation.current++; onClose(); } }}>
    <DialogContent className="max-w-[32rem]">
      <DialogHeader>
        <span className="mb-1.5 grid size-8 place-items-center rounded-lg bg-accent-soft text-primary"><Link2 className="size-4" /></span>
        <DialogTitle>Share snapshot</DialogTitle>
        <DialogDescription>The document travels inside the link, so it opens exactly as you see it — no account, no server copy.</DialogDescription>
      </DialogHeader>

      <div className="space-y-3 rounded-md border border-border p-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={protectedLink} onChange={(event) => {
            generation.current++; setProtectedLink(event.target.checked); setEncryptedUrl(''); setPassword(''); setBusy(false); setEncryptionError('');
          }} />Password protect this snapshot
        </label>
        {protectedLink && <>
          <p className="text-xs text-muted-foreground">Encrypted in your browser. Send the password separately. Forgotten passwords cannot be recovered; links cannot be revoked.</p>
          {!encryptedUrl ? <form onSubmit={(event) => { event.preventDefault(); void protect(); }} className="space-y-2">
            <label htmlFor="snapshot-password" className="text-xs">Password or passphrase (at least 12 characters)</label>
            <Input id="snapshot-password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
            <Button type="submit" disabled={busy}>{busy ? 'Encrypting...' : 'Create protected link'}</Button>
          </form> : <p role="status" className="text-xs text-primary">Password protection is on. The link and QR code contain encrypted content.</p>}
          {encryptionError && <p role="alert" className="text-xs text-destructive">{encryptionError}</p>}
        </>}
      </div>

      {url && <div className="flex flex-col gap-1.5">
        <label htmlFor="share-link" className="text-[9.5px] font-semibold tracking-[0.12em] text-faint uppercase">Snapshot link</label>
        <div className="flex items-center gap-1.5">
          <Input id="share-link" ref={field} readOnly value={url || ''} onFocus={(event) => event.currentTarget.select()}
            className="font-mono text-[11px]" />
          <Button size="sm" onClick={copy} className="shrink-0" aria-label="Copy snapshot link">
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </Button>
        </div>
      </div>}

      {message && <p role="status" className={cn('rounded-md px-2.5 py-2 text-[11px] leading-relaxed',
        copied ? 'bg-accent-soft text-primary' : 'bg-warning/10 text-warning')}>{message}</p>}

      <div className="flex items-start gap-2 rounded-md border border-border bg-elevated/60 px-2.5 py-2">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Snapshots are <span className="font-medium text-foreground">immutable</span>. Editing this document later will not change a link you already shared — create a new snapshot to send the update.
        </p>
      </div>

      {qr && <div className="rounded-md border border-border">
        <button type="button" onClick={() => setShowQr((value) => !value)} aria-expanded={showQr}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[11px] font-medium text-muted-foreground transition-colors duration-150 ease-snappy hover:text-foreground">
          <QrCode className="size-3.5" />Open on a phone
          <span className="ml-auto font-mono text-[9.5px] text-faint">{showQr ? 'hide' : 'show'}</span>
        </button>
        {showQr && <div className="flex flex-col items-center gap-3 border-t border-border p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR code for this snapshot link" width={360} height={360} className="h-auto w-full max-w-[360px] shrink-0 rounded bg-white" />
          <p className="text-center text-xs leading-relaxed text-muted-foreground">Scan with a phone camera.{protectedLink ? ' The recipient will also need the password.' : ' Opens this snapshot on another device.'}</p>
          <Button variant="secondary" size="sm" asChild><a href={qr} download="mailmark-snapshot-qr.png">Download QR image</a></Button>
        </div>}
      </div>}

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <Button variant="ghost" size="sm" onClick={() => { generation.current++; onClose(); }}>Close</Button>
        {url ? <Button variant="secondary" size="sm" asChild>
          <a href={url} target="_blank" rel="noopener noreferrer">Open snapshot<ExternalLink className="size-3" /></a>
        </Button> : busy ? <LoaderCircle className="spinning size-4 text-muted-foreground" /> : null}
      </div>
    </DialogContent>
  </Dialog>;
}
