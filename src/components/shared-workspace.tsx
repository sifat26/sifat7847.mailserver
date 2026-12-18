'use client';

import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, Download, Eye, LoaderCircle, Moon, PenLine, RefreshCw, Save, Share2, Sun } from 'lucide-react';
import Editor from './editor';
import Reader from './reader';
import CloudShareDialog from './cloud-share-dialog';
import { Button } from './ui/button';
import { TooltipProvider } from './ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';
import { documentFromMarkdown, errorMessage, MAX_CHARACTERS, toggleTask, type StudioDocument } from '@/lib/documents';
import { fetchSharedDocument, saveSharedDocument, sharedAccess, sharedUrl, SharedRequestError, type ManagedShare, type SharedDocument } from '@/lib/shared-documents';
import { useStudioStore } from '@/store/use-studio-store';
import type { EditorHandle } from './source-editor';
import type { DocumentAction } from '@/lib/document-export';

const downloads: { action: DocumentAction; label: string }[] = [
  { action: 'pdf', label: 'PDF document' }, { action: 'docx', label: 'Microsoft Word' },
  { action: 'markdown', label: 'Markdown source' }, { action: 'html', label: 'Web document' },
  { action: 'copy', label: 'Copy formatted text' }, { action: 'print', label: 'Print document' },
];

export default function SharedWorkspace({ id }: { id: string }) {
  const store = useStudioStore();
  const [document, setDocument] = useState<SharedDocument | null>(null);
  const [title, setTitle] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [token, setToken] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [managedShare, setManagedShare] = useState<ManagedShare>();
  const [accessLost, setAccessLost] = useState(false);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const loadingRef = useRef(true);
  const loadedHref = useRef('');
  const skipUnload = useRef(false);
  const editor = useRef<EditorHandle>(null);
  const preview = useRef<HTMLDivElement>(null);
  const dirty = Boolean(document && (markdown !== document.markdown || title !== document.title));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const deferred = useDeferredValue(markdown);
  const previewDocument = { ...documentFromMarkdown(deferred), title };
  const current: StudioDocument = { title, markdown, html: '' };
  const canEdit = Boolean(document && document.permission !== 'view' && !accessLost);
  const linkedDraft = store.documents.find(draft => draft.share?.id === id && draft.share.ownerToken === token);

  const notify = useCallback((message: string, error = false) => setNotice({ message, error }), []);
  const useDocument = useCallback((doc: SharedDocument) => {
    setDocument(doc); setTitle(doc.title); setMarkdown(doc.markdown); setAccessLost(false);
  }, []);

  const load = useCallback(async (viewOnly = false) => {
    if (savingRef.current || (dirtyRef.current && !window.confirm('Discard your unsaved changes and load the latest saved version? Download Markdown first to keep your edits.'))) {
      if (loadedHref.current) window.history.replaceState({}, '', loadedHref.current);
      if (savingRef.current) notify('Wait for the save request to finish before loading another version.', true);
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(new DOMException('The shared document took too long to load. Please try again.', 'TimeoutError')), 15000);
    loadingRef.current = true;
    setLoading(true); setError(''); setNotice(null);
    try {
      const key = viewOnly ? undefined : sharedAccess(window.location.href)?.token;
      setToken(key);
      if (viewOnly) window.history.replaceState({}, '', sharedUrl(id, window.location.href));
      const href = window.location.href;
      const doc = await fetchSharedDocument(id, key, controller.signal);
      if (controller.signal.aborted) return;
      loadedHref.current = href;
      useDocument(doc);
      setEditing(false);
    } catch (error) {
      if (controller.signal.aborted && controller.signal.reason?.name !== 'TimeoutError') return;
      setError(errorMessage(error));
    } finally { clearTimeout(timeout); if (request.current === controller) { loadingRef.current = false; setLoading(false); } }
  }, [id, useDocument, notify]);

  useEffect(() => {
    store.hydrate();
    if (window.matchMedia('(max-width: 640px)').matches && useStudioStore.getState().layout === 'split') store.setLayout('source');
    void load();
    const changed = () => { void load(); };
    window.addEventListener('hashchange', changed);
    return () => { request.current?.abort(); window.removeEventListener('hashchange', changed); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  useEffect(() => { if (store.ready) { window.document.documentElement.dataset.theme = store.theme; window.document.documentElement.style.colorScheme = store.theme; } }, [store.ready, store.theme]);
  useEffect(() => {
    if (!dirty && !saving) return;
    const protect = (event: BeforeUnloadEvent) => { if (!skipUnload.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty, saving]);

  const save = useCallback(async () => {
    if (!document || !token || !dirty || !canEdit || savingRef.current || loadingRef.current) return;
    const submittedTitle = title;
    const submittedMarkdown = markdown;
    savingRef.current = true;
    setSaving(true); setNotice(null);
    try {
      const result = await saveSharedDocument(document, token, submittedTitle, submittedMarkdown);
      setDocument(result);
      setTitle(value => value === submittedTitle ? result.title : value);
      notify('Saved to the shared document. Everyone can see this version when they reload the link.');
    } catch (error) {
      if (error instanceof SharedRequestError && error.status === 403) setAccessLost(true);
      notify(errorMessage(error), true);
    } finally { savingRef.current = false; setSaving(false); }
  }, [document, token, dirty, canEdit, title, markdown, notify]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (canEdit) void save(); } };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [save, canEdit]);

  async function download(action: DocumentAction) {
    if (!document || exporting) return;
    setExporting(true);
    try { const { performDocumentAction } = await import('@/lib/document-export'); await performDocumentAction(current, action, notify); }
    catch (error) { notify(errorMessage(error), true); }
    finally { setExporting(false); }
  }

  return <TooltipProvider delayDuration={400}><div className="flex h-dvh min-w-0 flex-col bg-canvas text-foreground">
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface p-2.5">
      <Button variant="ghost" size="sm" asChild><a href="/"><ArrowLeft className="size-4" /><span className="hidden sm:inline">Workspace</span></a></Button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{document?.title || 'Shared document'}</p>
        <p className="text-[11px] text-muted-foreground">{accessLost ? 'Editing access unavailable' : document ? document.permission === 'owner' ? 'Owner access' : document.permission === 'edit' ? 'Editing allowed' : 'View only' : 'MailMark Studio'}</p>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label={`Switch to ${store.theme === 'dark' ? 'light' : 'dark'} mode`} onClick={store.toggleTheme}>{store.theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}</Button>
      <Button variant="ghost" size="sm" disabled={loading || saving || manageOpen} onClick={() => void load()} aria-label="Load latest saved version"><RefreshCw className="size-3.5" /><span className="hidden sm:inline">Load latest</span></Button>
      {document && <>
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="secondary" size="sm" disabled={exporting}><Download className="size-3.5" /><span className="hidden sm:inline">Download</span><ChevronDown className="size-3" /></Button></DropdownMenuTrigger><DropdownMenuContent>
          {downloads.map(item => <DropdownMenuItem key={item.action} onSelect={() => void download(item.action)}>{item.label}</DropdownMenuItem>)}
        </DropdownMenuContent></DropdownMenu>
        {document.permission === 'owner' && <Button variant="secondary" size="sm" disabled={saving || loading || dirty} onClick={() => setManageOpen(true)}><Share2 className="size-3.5" />Manage share</Button>}
        {canEdit && <Button variant="secondary" size="sm" onClick={() => setEditing(value => !value)} disabled={loading}>{editing ? <Eye className="size-3.5" /> : <PenLine className="size-3.5" />}{editing ? 'Read' : 'Edit'}</Button>}
        {canEdit && <Button size="sm" disabled={!dirty || saving || loading || !title.trim() || title.trim().length > 200 || !markdown.trim() || markdown.length > MAX_CHARACTERS} onClick={() => void save()}>{saving ? <LoaderCircle className="spinning size-3.5" /> : <Save className="size-3.5" />}{saving ? 'Saving...' : 'Save changes'}</Button>}
      </>}
    </header>
    {notice && <div role={notice.error ? 'alert' : 'status'} className={`flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3 text-xs ${notice.error ? 'bg-destructive/10 text-destructive' : 'bg-accent-soft text-primary'}`}><span>{notice.message}</span><button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">Dismiss</button></div>}
    {dirty && <p role="status" className="shrink-0 border-b border-border bg-warning/10 px-4 py-2 text-xs text-warning">Unsaved changes. Choose Save changes to update the shared link. Download Markdown to keep a separate copy. Save or reload before managing access.</p>}
    {(error || accessLost) && <div className="shrink-0 border-b border-border px-4 py-2"><Button variant="secondary" size="sm" disabled={loading || saving} onClick={() => void load(true)}>Open view-only link without an access key</Button></div>}
    {document && editing && canEdit && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
      <input aria-label="Shared document title" maxLength={200} value={title} onChange={event => setTitle(event.target.value)} className="h-8 min-w-40 flex-1 rounded-md border border-border bg-canvas px-2 text-sm outline-none focus:border-primary" />
      <select aria-label="Shared editor layout" value={store.layout} onChange={event => { const value = event.target.value; if (value === 'source' || value === 'split' || value === 'preview') store.setLayout(value); }} className="h-8 rounded-md border border-border bg-canvas px-2 text-xs"><option value="source">Write</option><option value="split">Side by side</option><option value="preview">Preview</option></select>
    </div>}
    <main className="min-h-0 flex-1">
      {document && !loading && !error && editing && canEdit
        ? <Editor value={markdown} preview={previewDocument} theme={store.theme} layout={store.layout} syncScroll={store.syncScroll} overLimit={markdown.length > MAX_CHARACTERS}
          onChange={setMarkdown} onToggleTask={index => setMarkdown(toggleTask(markdown, index))} onNotice={notify} onSyncScroll={store.setSyncScroll} editorRef={editor} previewRef={preview}
          onClear={() => { if (window.confirm('Clear your pending edits? This will not delete the saved version.')) setMarkdown(''); }}
          onImport={() => notify('Import files from your local workspace. Paste Markdown here to update this shared document.', true)} />
        : <Reader document={document ? current : null} theme={store.theme} loading={loading || !store.ready} error={error} shared label={dirty ? 'Unsaved preview' : 'Shared document'}
          font={store.readerFont} width={store.readerWidth} size={store.readerSize} onFont={store.setReaderFont} onWidth={store.setReaderWidth} onSize={store.setReaderSize}
          onRetry={() => void load()} onOpenWorkspace={() => { window.location.href = '/'; }} onPrint={() => void download('print')} onNotice={notify}
          onEditCopy={() => {
            store.createDocument(markdown, title);
            if (!useStudioStore.getState().saved) { notify('The local copy could not be saved. Download Markdown before leaving this page.', true); return; }
            skipUnload.current = true; window.location.href = '/';
          }} />}
    </main>
    {document && <footer className="flex shrink-0 flex-wrap justify-between gap-2 border-t border-border bg-surface px-4 py-2 text-[11px] text-muted-foreground"><span>{markdown.length.toLocaleString()} / 100,000 characters</span><span>{dirty ? 'Not saved' : `Saved version ${document.revision}`} - {new Date(document.updatedAt).toLocaleString()}</span></footer>}
    {manageOpen && document && token && <CloudShareDialog document={document} managed={managedShare || linkedDraft?.share} ownerAccess={{ id, token }} onClose={() => setManageOpen(false)}
      onChanged={useDocument} onManaged={share => {
        setManagedShare(share);
        for (const draft of store.documents) if (draft.share?.id === id) store.setDocumentShare(draft.id, share);
        if (!useStudioStore.getState().saved) notify('Browser storage failed. Keep the private management link for recovery.', true);
      }} onRevoked={() => { setDocument(null); setTitle(''); setMarkdown(''); setError('This shared document was deleted and all its links have been revoked.'); }} />}
  </div></TooltipProvider>;
}
