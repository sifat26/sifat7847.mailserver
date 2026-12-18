'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';
import { shareDriveFile, downloadDriveFile, listDriveFiles, uploadDriveFile, type DriveFile } from '@/lib/google-drive';
import DriveFileViewer, { type FilePreview } from './drive-file-viewer';
import { errorMessage } from '@/lib/documents';
import type { GoogleAccount } from '@/hooks/use-google-account';

interface GoogleIdentity {
  picker?: {
    PickerBuilder: new () => PickerBuilder;
    ViewId: { DOCS: string };
  };
}
interface PickerInstance { setVisible: (visible: boolean) => void; dispose: () => void }
interface PickerBuilder {
  addView: (view: string) => PickerBuilder; setOAuthToken: (token: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder; setAppId: (id: string) => PickerBuilder;
  setOrigin: (origin: string) => PickerBuilder;
  setCallback: (callback: (data: { action: string }) => void) => PickerBuilder;
  build: () => PickerInstance;
}
declare global { interface Window { google?: GoogleIdentity; gapi?: { load: (name: string, options: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void }) => void } } }

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const PICKER_KEY = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
const PREVIEW_LIMIT = 20 * 1024 * 1024;

export default function GoogleDriveFiles({ onImport, account }: { onImport: (text: string, filename: string) => void; account: GoogleAccount }) {
  const [pickerReady, setPickerReady] = useState(false);
  const [picking, setPicking] = useState(false);
  const [shareFile, setShareFile] = useState<DriveFile | null>(null);
  const [recipient, setRecipient] = useState('');
  const picker = useRef<PickerInstance | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [nextPage, setNextPage] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const operation = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const previewContainer = useRef<HTMLDivElement>(null);
  const user = account.session?.user;
  const connected = Boolean(user && account.session?.driveConnected);
  const otherOrigin = account.session?.authOrigin && typeof window !== 'undefined' && window.location.origin !== account.session.authOrigin;

  useEffect(() => () => { picker.current?.dispose(); operation.current?.abort(); }, []);
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);
  useEffect(() => { if (preview) previewContainer.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [preview]);
  useEffect(() => { clearConnection(); }, [user?.id, connected]);
  useEffect(() => {
    if (connected) void run('Loading files', (signal, token) => refresh(token, signal));
    return () => { operation.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, user?.id]);

  async function run(label: string, action: (signal: AbortSignal, token: string) => Promise<void>) {
    operation.current?.abort();
    const controller = new AbortController(); operation.current = controller;
    setBusy(label); setError(''); setMessage('');
    try { const token = await account.getDriveToken(controller.signal); if (!controller.signal.aborted) await action(controller.signal, token); }
    catch (reason) { if (!controller.signal.aborted) setError(errorMessage(reason)); }
    finally { if (operation.current === controller) setBusy(''); }
  }

  async function refresh(accessToken: string, signal: AbortSignal, page = '') {
    const result = await listDriveFiles(accessToken, signal, page);
    if (signal.aborted) return;
    setFiles(previous => page ? [...previous, ...result.files] : result.files); setNextPage(result.nextPageToken);
  }

  function clearConnection() {
    picker.current?.dispose(); picker.current = null; setPicking(false); setShareFile(null); setRecipient('');
    operation.current?.abort(); setFiles([]); setNextPage(''); setPreview(null); setBusy(''); setMessage('');
  }

  async function openFile(file: DriveFile) {
    const googleDocument = ['application/vnd.google-apps.document', 'application/vnd.google-apps.spreadsheet', 'application/vnd.google-apps.presentation', 'application/vnd.google-apps.drawing'].includes(file.mimeType);
    if (!googleDocument && (!file.size || Number(file.size) > PREVIEW_LIMIT)) {
      setError('In-app preview supports files up to 20 MB. Use Open in Drive for this file.'); return;
    }
    await run('Opening file', async (signal, token) => {
      const blob = await downloadDriveFile(file, token, signal);
      if (blob.size > PREVIEW_LIMIT) throw new Error('This file exceeds the 20 MB preview limit. Open it in Drive.');
      const textType = !googleDocument && (file.mimeType.startsWith('text/') || /\.(md|markdown|txt|json|jsonc|csv|ts|tsx|js|jsx|mjs|cjs|html|htm|css|scss|less|yaml|yml|xml|py|go|rs|java|sh|sql|graphql)$/i.test(file.name));
      const text = textType ? await blob.text() : undefined;
      if (signal.aborted) return;
      setPreview({ file, url: URL.createObjectURL(blob), blob, text });
    });
  }

  async function chooseFiles(signal: AbortSignal, token: string) {
    const api = window.google?.picker;
    if (!api || !PICKER_KEY || !CLIENT_ID || !token) { setError('Google Picker is not ready. Try again.'); return; }
    setError(''); setPicking(true);
    try {
      picker.current?.dispose();
      picker.current = new api.PickerBuilder().addView(api.ViewId.DOCS).setOAuthToken(token).setDeveloperKey(PICKER_KEY)
        .setAppId(CLIENT_ID.split('-')[0]).setOrigin(window.location.origin).setCallback(data => {
          if (data.action === 'picked' || data.action === 'cancel') {
            setPicking(false); picker.current?.setVisible(false);
            if (data.action === 'picked') void run('Loading selected files', (nextSignal, nextToken) => refresh(nextToken, nextSignal));
          } else if (data.action === 'error') { setPicking(false); setError('Google Picker failed. Check the API key restrictions and enabled APIs.'); }
        }).build();
      if (!signal.aborted) picker.current.setVisible(true);
    } catch (reason) { setPicking(false); setError(errorMessage(reason)); }
  }

  return <>
    {PICKER_KEY && <Script src="https://apis.google.com/js/api.js" onReady={() => window.gapi?.load('picker', {
      callback: () => setPickerReady(true), onerror: () => setError('Google Picker could not load.'), timeout: 15000, ontimeout: () => setError('Google Picker timed out. Reload and try again.'),
    })} onError={() => setError('Google Picker script could not load.')} />}
    <section aria-label="Google Drive files" className="space-y-4">
        <header><h2 className="text-base font-semibold">Your Google Drive</h2><p className="mt-1 text-sm text-muted-foreground">Uploaded and selected files appear here. Open previews, download originals, or share with specific people.</p></header>
        {!connected ? <div className="space-y-3 rounded-lg border border-border p-4">
          <p className="text-sm">{user ? `Signed in as ${user.email}. Connect Drive to choose your files.` : 'Sign in with Google and authorize access to files you choose.'}</p>
          {otherOrigin ? <Button asChild><a href={account.session?.authOrigin}>Continue on MailMark Studio</a></Button>
            : <Button disabled={account.loading || account.busy} onClick={() => void account.signIn(true)}>{account.busy ? 'Opening Google...' : user ? 'Connect Google Drive' : 'Sign in and connect Drive'}</Button>}
        </div>
          : <>
            <p className="text-sm text-primary">{user?.email}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => input.current?.click()} disabled={Boolean(busy)}>Upload a file</Button>
              <Button variant="secondary" onClick={() => void run('Opening file picker', chooseFiles)} disabled={!pickerReady || !PICKER_KEY || Boolean(busy) || picking}>Choose from Google Drive</Button>
              <Button variant="secondary" onClick={() => void run('Refreshing', (signal, token) => refresh(token, signal))} disabled={Boolean(busy)}>Refresh</Button>
            </div>
            <input ref={input} type="file" className="sr-only" aria-label="Upload file to Google Drive" disabled={Boolean(busy)} onChange={event => {
              const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
              setProgress(0);
              void run('Uploading', async (signal, token) => {
                const uploaded = await uploadDriveFile(file, token, signal, setProgress);
                if (signal.aborted) return;
                setFiles(previous => [uploaded, ...previous]); setMessage(`${uploaded.name} uploaded to your private Google Drive.`);
              });
            }} />
            {busy && <div role="status" className="text-sm">{busy}{busy === 'Uploading' ? ` ${progress}%` : '...'}
              {busy === 'Uploading' && <><progress value={progress} max={100} className="ml-2" /><Button variant="ghost" onClick={() => { operation.current?.abort(); setBusy(''); setMessage('Upload cancelled. Refresh to check whether Google completed the file before cancellation.'); }}>Cancel upload</Button></>}
            </div>}
            <div aria-label="Google Drive file list" className="max-h-[28rem] space-y-2 overflow-y-auto">
              {!files.length && !busy && <p className="text-sm text-muted-foreground">Upload a file or choose existing files from Google Drive. Only files you authorize appear here.</p>}
              {files.map(file => <div key={file.id} className="flex flex-wrap items-center gap-2 rounded border border-border p-2">
                <span className="min-w-0 flex-1 break-all text-sm">{file.name}</span>
                <Button size="sm" variant="secondary" disabled={Boolean(busy)} onClick={() => void openFile(file)}>Open here</Button>
                <Button size="sm" variant="secondary" disabled={Boolean(busy) || !file.canShare} onClick={() => { setShareFile(file); setRecipient(''); setMessage(''); }}>Share</Button>
                <Button size="sm" variant="ghost" asChild><a href={`https://drive.google.com/file/d/${encodeURIComponent(file.id)}/view`} target="_blank" rel="noopener noreferrer">Open in Drive</a></Button>
              </div>)}
            </div>
            {nextPage && <Button variant="secondary" disabled={Boolean(busy)} onClick={() => void run('Loading files', (signal, token) => refresh(token, signal, nextPage))}>Load more</Button>}
          </>}
        {shareFile && connected && <form className="space-y-3 rounded-md border border-border p-3" onSubmit={event => {
          event.preventDefault();
          void run('Sharing file', async (signal, token) => { await shareDriveFile(shareFile.id, recipient, token, signal); if (!signal.aborted) { setMessage(`Viewer access granted to ${recipient.trim()}. Google sent an invitation.`); setShareFile(null); setRecipient(''); } });
        }}>
          <h2 className="text-sm font-medium">Share {shareFile.name}</h2>
          <p className="text-xs text-muted-foreground">Only this person receives viewer access. Google emails an invitation. Existing permissions stay unchanged; manage or remove access in Google Drive.</p>
          <label className="block text-sm">Recipient Google account<input type="email" required value={recipient} onChange={event => setRecipient(event.target.value)} className="mt-1 block w-full rounded border border-border bg-canvas p-2" placeholder="person@example.com" /></label>
          <div className="flex gap-2"><Button type="submit" disabled={Boolean(busy)}>Share and send invitation</Button><Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => setShareFile(null)}>Cancel</Button></div>
        </form>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {account.error && <p role="alert" className="text-sm text-destructive">{account.error}</p>}
        {message && <p role="status" className="text-sm text-primary">{message}</p>}
        {preview && <div ref={previewContainer}><DriveFileViewer key={preview.url} preview={preview} onClose={() => setPreview(null)} onImport={text => onImport(text, preview.file.name)} /></div>}
    </section>
  </>;
}
