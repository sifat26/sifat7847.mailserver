'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, Link2, LoaderCircle, QrCode } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { errorMessage, type StudioDocument } from '@/lib/documents';
import { configureSharedDocument, createSharedDocument, fetchSharedDocument, revokeSharedDocument, sharedUrl, SharedRequestError, type ManagedShare, type SharedDocument } from '@/lib/shared-documents';

export default function CloudShareDialog({ document: source, managed, ownerAccess, onManaged, onChanged, onRevoked, onSnapshot, onClose }: {
  document: StudioDocument;
  managed?: ManagedShare;
  ownerAccess?: { id: string; token: string };
  onManaged?: (share?: ManagedShare) => void;
  onChanged?: (document: SharedDocument) => void;
  onRevoked?: () => void;
  onSnapshot?: () => void;
  onClose: () => void;
}) {
  const [document, setDocument] = useState<SharedDocument | null>(null);
  const [keys, setKeys] = useState(managed);
  const [ownerToken, setOwnerToken] = useState(managed?.ownerToken || ownerAccess?.token || '');
  const [allowEdits, setAllowEdits] = useState(false);
  const [selected, setSelected] = useState<'view' | 'edit'>('view');
  const [origin, setOrigin] = useState('');
  const [busy, setBusy] = useState(Boolean(managed || ownerAccess));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [qr, setQr] = useState('');
  const [qrError, setQrError] = useState('');
  const [missing, setMissing] = useState(false);
  const [retry, setRetry] = useState(0);
  const linkField = useRef<HTMLInputElement>(null);
  const managementField = useRef<HTMLInputElement>(null);
  const id = managed?.id || ownerAccess?.id;
  const initialToken = managed?.ownerToken || ownerAccess?.token;
  const link = document && origin && (selected === 'view' || keys?.editToken)
    ? sharedUrl(document.id, origin, selected, keys?.editToken) : '';
  const managementLink = document && origin && ownerToken ? sharedUrl(document.id, origin, 'owner', ownerToken) : '';

  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new DOMException('The sharing service took too long to respond. Close this dialog and try again.', 'TimeoutError')), 15000);
    setBusy(true); setError(''); setMissing(false);
    fetchSharedDocument(id, initialToken, controller.signal).then(async doc => {
      if (controller.signal.aborted) return;
      if (doc.permission !== 'owner') throw new Error('Use the private management link to change sharing settings.');
      setDocument(doc); setAllowEdits(doc.allowEdits);
      if (doc.allowEdits && managed?.editToken) {
        try { await fetchSharedDocument(id, managed.editToken, controller.signal); }
        catch (error) {
          if (error instanceof SharedRequestError && error.status === 403) {
            setKeys(undefined); setSelected('view');
            setMessage('The saved edit link was replaced. Use Replace edit link to generate a new one.');
          } else throw error;
        }
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted && controller.signal.reason?.name !== 'TimeoutError') return;
      setError(errorMessage(error));
      if (error && typeof error === 'object' && 'status' in error && error.status === 404) setMissing(true);
    }).finally(() => { clearTimeout(timeout); if (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError') setBusy(false); });
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [id, initialToken, managed?.editToken, retry]);

  useEffect(() => {
    if (!busy) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [busy]);

  useEffect(() => {
    setQr(''); setQrError('');
    if (!link) return;
    let active = true;
    import('qrcode').then(({ toDataURL }) => toDataURL(link, { width: 1024, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#09090b', light: '#ffffff' } }))
      .then(data => { if (active) setQr(data); })
      .catch(() => { if (active) setQrError('The QR image could not be generated. Copy the short link instead.'); });
    return () => { active = false; };
  }, [link]);

  async function copy(value: string, management = false) {
    try { await navigator.clipboard.writeText(value); setMessage(management ? 'Management link copied. Keep it private and save it somewhere safe.' : `${selected === 'edit' ? 'Editable' : 'View-only'} link copied.`); }
    catch { const field = management ? managementField : linkField; field.current?.focus(); field.current?.select(); setMessage('Clipboard access is blocked. The link is selected; press Ctrl+C or Cmd+C.'); }
  }

  async function create() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await createSharedDocument(source, allowEdits);
      setDocument(result.document); setKeys(result.share); setOwnerToken(result.share.ownerToken); onManaged?.(result.share);
      setMessage('Shared document created. Keep the private management link so you can change access or delete it later.');
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function configure(next: boolean, rotate = false) {
    if (!document) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await configureSharedDocument(document, ownerToken, next, rotate);
      setDocument(result.document); setAllowEdits(result.document.allowEdits);
      if (result.editToken) {
        const nextKeys = { id: document.id, ownerToken, editToken: result.editToken };
        setKeys(nextKeys); onManaged?.(nextKeys);
      }
      if (!next) setSelected('view');
      onChanged?.(result.document);
      setMessage(rotate ? 'A new edit link is ready. Previous edit links no longer grant editing.' : next ? 'Editing enabled for people with the edit link.' : 'Editing disabled. Existing view links still work.');
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function revoke() {
    if (!document || !window.confirm('Delete this shared document and revoke all its links? Local drafts and downloaded copies will remain.')) return;
    setBusy(true); setError('');
    try { await revokeSharedDocument(document.id, ownerToken); onManaged?.(undefined); onRevoked?.(); onClose(); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-[36rem]">
      <DialogHeader>
        <span className="mb-1 grid size-9 place-items-center rounded-lg bg-accent-soft text-primary"><Link2 className="size-4" /></span>
        <DialogTitle>{id || document ? 'Manage shared document' : 'Share with a short link'}</DialogTitle>
        <DialogDescription>A separate cloud copy opens from the same short link. People see the latest saved version, without a Google account.</DialogDescription>
      </DialogHeader>
      {busy && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="spinning size-4" />Updating sharing...</p>}
      {error && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
      {error && id && !missing && <Button variant="secondary" size="sm" disabled={busy} onClick={() => setRetry(value => value + 1)}>Reload sharing settings</Button>}
      {message && <p role="status" className="rounded-md bg-accent-soft p-3 text-xs text-primary">{message}</p>}
      {!document && !id && <>
        <p className="rounded-md bg-elevated p-3 text-xs leading-relaxed text-muted-foreground">Creating a link uploads this document to MailMark's cloud storage. Anyone with the view link can read it. This copy stays separate from your local draft.</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={allowEdits} disabled={busy} onChange={event => setAllowEdits(event.target.checked)} className="mt-1" /><span>Allow editing with a separate edit link<small className="mt-1 block text-xs text-muted-foreground">Recipients can edit and save changes that everyone sees from the same link.</small></span></label>
        <Button onClick={() => void create()} disabled={busy || source.markdown.length > 100000 || !source.markdown.trim()}>Create short link</Button>
      </>}
      {missing && <Button variant="secondary" disabled={busy} onClick={() => { onManaged?.(undefined); onClose(); }}>Remove unavailable share from this draft</Button>}
      {document && <>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={allowEdits} disabled={busy} onChange={event => void configure(event.target.checked)} className="mt-1" /><span>Allow edits<small className="mt-1 block text-xs text-muted-foreground">Only the edit link grants editing. The view link always stays read-only.</small></span></label>
        <div role="group" aria-label="Link permission" className="flex gap-2">
          <Button variant={selected === 'view' ? 'secondary' : 'ghost'} aria-pressed={selected === 'view'} size="sm" onClick={() => setSelected('view')}>View-only link</Button>
          <Button variant={selected === 'edit' ? 'secondary' : 'ghost'} aria-pressed={selected === 'edit'} size="sm" disabled={!allowEdits || !keys?.editToken} onClick={() => setSelected('edit')}>Editable link</Button>
        </div>
        {allowEdits && !keys?.editToken && <p className="text-xs text-muted-foreground">Use Replace edit link below to create an edit link from this management session.</p>}
        <div className="space-y-1.5"><label htmlFor="cloud-share-link" className="text-xs font-medium">{selected === 'edit' ? 'Anyone with this link can edit and save' : 'Anyone with this link can view'}</label>
          <div className="flex gap-2"><Input id="cloud-share-link" ref={linkField} value={link} readOnly onFocus={event => event.currentTarget.select()} className="font-mono text-xs" /><Button size="sm" disabled={!link} onClick={() => void copy(link)} aria-label="Copy short link"><Copy className="size-4" />Copy</Button></div>
        </div>
        <div className="flex flex-col items-center gap-2 rounded-lg border border-border p-3">
          <p className="flex items-center gap-2 text-xs font-medium"><QrCode className="size-4" />Scan to {selected === 'edit' ? 'edit' : 'read'} this document</p>
          {qr ? <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code for the ${selected === 'edit' ? 'editable' : 'view-only'} short link`} width={320} height={320} className="h-auto w-full max-w-80 rounded bg-white" />
            <Button variant="secondary" size="sm" asChild><a href={qr} download="mailmark-share-qr.png">Download QR image</a></Button>
          </> : <p role="status" className="p-6 text-xs text-muted-foreground">{qrError || 'Preparing QR image...'}</p>}
        </div>
        <details className="rounded-md border border-border p-3 text-xs">
          <summary className="cursor-pointer font-medium">Owner controls and private management link</summary>
          <p className="mt-3 leading-relaxed text-muted-foreground">Keep this link private. It allows editing, access changes, and deletion. Ownership is saved in this browser when possible; keep the link for recovery on another device.</p>
          <label htmlFor="cloud-owner-link" className="mt-3 block">Private management link</label>
          <div className="mt-1.5 flex gap-2"><Input id="cloud-owner-link" ref={managementField} value={managementLink} readOnly onFocus={event => event.currentTarget.select()} className="font-mono text-xs" /><Button variant="secondary" size="sm" aria-label="Copy private management link" onClick={() => void copy(managementLink, true)}><Copy className="size-4" /></Button></div>
          <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" size="sm" disabled={busy} onClick={() => { if (window.confirm('Replace the edit link? Previous edit links will stop granting editing.')) void configure(allowEdits, true); }}>Replace edit link</Button><Button variant="destructive" size="sm" disabled={busy} onClick={() => void revoke()}>Delete shared document</Button></div>
        </details>
        <p className="text-xs leading-relaxed text-muted-foreground">Use Open shared document to edit the cloud copy. Changes to your local draft do not update it. Saved changes appear when recipients reload; simultaneous changes are checked before saving.</p>
        <Button variant="secondary" disabled={busy} asChild><a href={managementLink} rel="noreferrer" aria-disabled={busy} onClick={event => { if (busy) event.preventDefault(); else onClose(); }}>Open shared document<ExternalLink className="size-3.5" /></a></Button>
      </>}
      <div className="flex flex-wrap justify-between gap-2"><Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>Close</Button>{onSnapshot && <Button variant="ghost" size="sm" disabled={busy} onClick={onSnapshot}>Use offline snapshot instead</Button>}</div>
    </DialogContent>
  </Dialog>;
}
