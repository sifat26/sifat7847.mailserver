'use client';

import dynamic from 'next/dynamic';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  Bold, Braces, Check, ChevronDown, CircleAlert, Clock3, Code2, Columns2, Command, Copy, Download, Eye,
  FileCode2, FileText, FolderOpen, Heading2, Image, Italic, Link2, List, ListChecks, ListOrdered, LoaderCircle,
  Mail, Menu, Minus, Moon, PanelLeftClose, PanelLeftOpen, PenLine, Printer, Quote, Share2, Sigma,
  Strikethrough, Sun, Table2, X, History, HelpCircle, MoreHorizontal, type LucideIcon,
} from 'lucide-react';
import Editor from './editor';
import Reader from './reader';
import Sidebar from './sidebar';
import WorkspaceContext from './workspace-context';
import { retryPendingLocalDrafts } from '@/lib/local-draft-storage';
import CommandPalette from './command-palette';
import ShareDialog from './share-dialog';
import CloudShareDialog from './cloud-share-dialog';
import UnlockSnapshot from './unlock-snapshot';
import GoogleDriveFiles from './google-drive-files';
import FilesPanel, { type FileLocation } from './files-panel';
import AccountMenu from './account-menu';
import { googleCallbackError, useGoogleAccount } from '@/hooks/use-google-account';
import VersionHistory from './version-history';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { isEncryptedSnapshot } from '@/lib/encrypted-snapshots';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useActiveHeading } from '@/hooks/use-active-heading';
import { createSnapshot, documentFromMarkdown, errorMessage, getSource, loadDocument, MAX_CHARACTERS, toggleTask, type StudioDocument } from '@/lib/documents';
import { documentStats, extractOutline } from '@/lib/markdown';
import { cn } from '@/lib/utils';
import { useStudioStore, type Layout, type View } from '@/store/use-studio-store';
import type { EditorHandle, FormatAction } from './source-editor';
import type { EmailSeed } from './email-studio';
import type { DocumentAction } from '@/lib/document-export';

const EmailStudio = dynamic(() => import('./email-studio'), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center gap-2 text-[11.5px] text-muted-foreground"><LoaderCircle className="spinning size-3.5" />Loading email studio…</div>,
});

const tools: { action: FormatAction; label: string; icon: LucideIcon; divider?: boolean }[] = [
  { action: 'bold', label: 'Bold', icon: Bold }, { action: 'italic', label: 'Italic', icon: Italic }, { action: 'strike', label: 'Strikethrough', icon: Strikethrough },
  { action: 'heading', label: 'Heading', icon: Heading2, divider: true }, { action: 'quote', label: 'Quote', icon: Quote },
  { action: 'list', label: 'Bulleted list', icon: List, divider: true }, { action: 'ordered', label: 'Numbered list', icon: ListOrdered }, { action: 'task', label: 'Checklist', icon: ListChecks },
  { action: 'link', label: 'Insert link', icon: Link2, divider: true }, { action: 'image', label: 'Insert image', icon: Image }, { action: 'code', label: 'Code block', icon: Code2 },
  { action: 'math', label: 'Math formula', icon: Sigma }, { action: 'table', label: 'Insert table', icon: Table2 }, { action: 'rule', label: 'Horizontal rule', icon: Minus },
];

const exportActions: { action: DocumentAction; label: string; detail: string; icon: LucideIcon }[] = [
  { action: 'pdf', label: 'PDF document', detail: '.pdf', icon: FileText },
  { action: 'docx', label: 'Microsoft Word', detail: '.docx', icon: FileText },
  { action: 'markdown', label: 'Markdown source', detail: '.md', icon: Braces },
  { action: 'html', label: 'Web document', detail: '.html', icon: FileCode2 },
  { action: 'copy', label: 'Copy formatted text', detail: '', icon: Copy },
  { action: 'email', label: 'Open in email studio', detail: '', icon: Mail },
];

const layouts: { id: Layout; label: string; icon: LucideIcon }[] = [
  { id: 'source', label: 'Write', icon: Code2 },
  { id: 'split', label: 'Side by side', icon: Columns2 },
  { id: 'preview', label: 'Preview', icon: Eye },
];

function IconTip({ label, children }: { label: string; children: ReactElement }) {
  return <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>;
}

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { id: T; label: string; icon: LucideIcon }[]; label: string }) {
  return <div role="group" aria-label={label} className="flex shrink-0 items-center gap-0.5 rounded-md bg-elevated p-0.5">
    {options.map(({ id, label: text, icon: Icon }) => <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={value === id} aria-label={text}
      className={cn('inline-flex h-6 items-center gap-1.5 rounded px-1.5 text-[11px] font-medium transition-colors duration-150 ease-snappy',
        value === id ? 'bg-surface text-foreground' : 'text-muted-foreground hover:text-foreground')}>
      <Icon className="hidden size-3 sm:block" /><span>{text}</span>
    </button>)}
  </div>;
}

function DocumentTitle({ id, title, onRename }: { id: string; title: string; onRename: (id: string, title: string) => void }) {
  const [value, setValue] = useState(title);
  useEffect(() => setValue(title), [title]);

  return <input value={value} onChange={(event) => setValue(event.target.value)}
    onBlur={() => { if (value !== title) onRename(id, value); }}
    onKeyDown={(event) => {
      if (event.key === 'Enter') event.currentTarget.blur();
      if (event.key === 'Escape') { event.preventDefault(); setValue(title); }
    }}
    aria-label="Document title" spellCheck={false}
    className="min-w-0 max-w-[22rem] flex-1 truncate rounded border border-transparent bg-transparent px-1 py-0.5 text-[12.5px] font-medium text-foreground outline-none transition-colors duration-150 ease-snappy hover:border-border focus:border-primary/50 focus:bg-elevated" />;
}

export default function Studio() {
  const store = useStudioStore();
  const googleAccount = useGoogleAccount();
  const { ready, saved, saveStatus, storageError, documents: allDocuments, activeId, theme, view, layout, zen, syncScroll, readerFont, readerWidth, readerSize } = store;
  const documents = allDocuments.filter(doc => !doc.deletedAt);
  const activeDraft = documents.find((item) => item.id === activeId);
  const markdown = activeDraft?.markdown ?? '';

  const [booted, setBooted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const effectiveLayout: Layout = compact && layout === 'split' ? 'source' : layout;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [fileLocation, setFileLocation] = useState<FileLocation>('local');
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const historyDocument = documents.find(doc => doc.id === historyId);
  const [readerDoc, setReaderDoc] = useState<StudioDocument | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState('');
  const [readerLocked, setReaderLocked] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [cloudShareOpen, setCloudShareOpen] = useState(false);
  const [notification, setNotification] = useState<{ message: string; error: boolean; id: number } | null>(null);
  const [exporting, setExporting] = useState<DocumentAction | null>(null);
  const [emailSeed, setEmailSeed] = useState<EmailSeed | null>(null);
  const [savedAt, setSavedAt] = useState(() => Date.now());
  const [shared, setShared] = useState(false);

  const editor = useRef<EditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const previewScroll = useRef<HTMLDivElement>(null);
  const readerScroll = useRef<HTMLDivElement>(null);
  const navigationTrigger = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const markdownRef = useRef(markdown);
  markdownRef.current = markdown;

  // Reader view must describe the document on screen (a shared snapshot), never the local draft.
  const sourceMarkdown = view === 'reader' ? readerDoc?.markdown ?? '' : markdown;
  const deferredMarkdown = useDeferredValue(sourceMarkdown);
  const outline = useMemo(() => extractOutline(deferredMarkdown), [deferredMarkdown]);
  const stats = useMemo(() => documentStats(sourceMarkdown), [sourceMarkdown]);
  const activeHeading = useActiveHeading(
    view === 'reader' ? readerScroll : previewScroll,
    outline,
    ready && booted && (view === 'reader'
      ? Boolean(readerDoc) && !readerLoading && !readerError
      : view === 'markdown' && layout !== 'source'),
  );
  const overLimit = stats.characters > MAX_CHARACTERS;

  const previewDoc = useMemo(() => documentFromMarkdown(deferredMarkdown), [deferredMarkdown]);
  const activeDoc = useMemo(() => (view === 'files' ? null : view === 'reader' ? readerDoc : { ...documentFromMarkdown(markdown), title: activeDraft?.title || 'Untitled document' }), [view, readerDoc, markdown, activeDraft?.title]);
  const canExport = Boolean(activeDoc && (activeDoc.markdown.trim() || activeDoc.html.trim()));
  const canShare = Boolean(activeDoc?.markdown.trim());

  const notify = useCallback((message: string, error = false) => setNotification({ message, error, id: Date.now() }), []);
  const consumeEmailSeed = useCallback(() => setEmailSeed(null), []);
  const closeShare = useCallback(() => setShareUrl(null), []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('authError')) notify(googleCallbackError(url.searchParams.get('authError') || ''), true);
    if (url.searchParams.get('auth') === 'success') {
      notify('Signed in with Google. Your local documents stay on this device.');
      if (url.searchParams.get('drive') === '1') { url.searchParams.set('view', 'files'); url.searchParams.set('location', 'drive'); }
    }
    if (url.searchParams.has('auth') || url.searchParams.has('authError')) {
      url.searchParams.delete('auth'); url.searchParams.delete('authError'); url.searchParams.delete('drive');
      window.history.replaceState({}, '', url);
    }
  }, [notify]);

  useEffect(() => { if (googleAccount.error) notify(googleAccount.error, true); }, [googleAccount.error, notify]);

  useEffect(() => { store.hydrate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [ready, theme]);

  useEffect(() => {
    if (!ready) return;
    if (saved) setSavedAt(Date.now());
  }, [ready, saved]);

  const openReader = useCallback((href: string, password?: string) => {
    request.current?.abort();
    const locked = isEncryptedSnapshot(href);
    setReaderLocked(locked);
    if (locked && !password) {
      request.current = null;
      setReaderDoc(null); setReaderError(''); setReaderLoading(false);
      document.title = 'Protected snapshot | MailMark Studio';
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(new DOMException('The shared document took too long to load. Please try again.', 'TimeoutError')), 15000);
    setReaderLoading(true);
    setReaderError('');
    setReaderDoc(null);
    loadDocument(href, markdownRef.current, fetch, controller.signal, password).then((doc) => {
      if (!controller.signal.aborted) { setReaderLocked(false); setReaderDoc(doc); document.title = `${doc.title} | MailMark Studio`; }
    }).catch((error: unknown) => {
      if (controller.signal.aborted && controller.signal.reason?.name !== 'TimeoutError') return;
      console.error('Shared document could not load:', error);
      setReaderError(errorMessage(error));
      document.title = 'Document unavailable | MailMark Studio';
    }).finally(() => {
      clearTimeout(timeout);
      if (request.current === controller) setReaderLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const route = () => {
      const source = getSource(window.location.href);
      const url = new URL(window.location.href);
      const nextView = source.reader ? 'reader' : url.searchParams.get('view') === 'files' ? 'files' : 'markdown';
      const linkedId = url.searchParams.get('doc');
      if (!source.reader && linkedId) {
        if (useStudioStore.getState().documents.some(doc => doc.id === linkedId && !doc.deletedAt)) store.selectDocument(linkedId);
        else notify('That document is unavailable on this device. Check Trash or import its workspace backup.', true);
      }
      setShared(source.reader);
      store.setView(nextView);
      if (nextView === 'files') setFileLocation(url.searchParams.get('location') === 'drive' ? 'drive' : 'local');
      if (source.reader) openReader(window.location.href);
      else { request.current?.abort(); document.title = 'MailMark Studio | Your document workspace'; }
      setBooted(true);
    };
    route();
    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', route);
    return () => { request.current?.abort(); window.removeEventListener('hashchange', route); window.removeEventListener('popstate', route); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, openReader]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal }).catch((error: unknown) => {
      if (!controller.signal.aborted) console.warn('Server health check failed:', error);
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => setNotification(null), notification.error ? 9000 : 4500);
    return () => clearTimeout(timer);
  }, [notification]);

  useEffect(() => {
    const desktop = matchMedia('(min-width: 768px)');
    const closeOnDesktop = () => { setCompact(!desktop.matches); if (desktop.matches) setSidebarOpen(false); };
    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  const navigate = useCallback((next: View, location?: FileLocation) => {
    const url = new URL('/', window.location.href);
    if (next === 'reader') url.searchParams.set('view', 'reader');
    if (next === 'files') {
      const selected = location ?? fileLocation;
      url.searchParams.set('view', 'files'); url.searchParams.set('location', selected);
      setFileLocation(selected);
    }
    window.history.replaceState({}, '', url);
    store.setView(next);
    setSidebarOpen(false);
    setShared(false);
    if (next === 'reader') openReader(url.href);
    else { request.current?.abort(); document.title = 'MailMark Studio | Your document workspace'; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openReader, fileLocation]);

  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => {
      const current = useStudioStore.getState();
      const emailSaved = retryPendingLocalDrafts();
      if ((!current.saved && !current.retrySave()) || !emailSaved) { event.preventDefault(); event.returnValue = ''; }
    };
    const flush = () => { if (document.visibilityState === 'hidden') useStudioStore.getState().retrySave(); };
    window.addEventListener('beforeunload', protect);
    document.addEventListener('visibilitychange', flush);
    return () => { window.removeEventListener('beforeunload', protect); document.removeEventListener('visibilitychange', flush); };
  }, []);

  const share = useCallback(() => {
    try {
      if (!activeDoc?.markdown.trim()) throw new Error('Add Markdown content before creating a share link.');
      if (view === 'markdown') { setCloudShareOpen(true); return; }
      if (view === 'reader' && isEncryptedSnapshot(window.location.href)) {
        setShareUrl(window.location.href);
        return;
      }
      setShareUrl(createSnapshot(activeDoc.markdown, window.location.href));
    } catch (error) { notify(errorMessage(error), true); }
  }, [activeDoc, notify, view]);

  const selectDocument = useCallback((id: string) => {
    if (!useStudioStore.getState().documents.some(doc => doc.id === id && !doc.deletedAt)) { notify('That document is unavailable. Check Trash or import its backup.', true); return; }
    store.selectDocument(id);
    navigate('markdown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  const createDocument = useCallback(() => {
    store.createDocument('');
    navigate('markdown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  const exportDocument = useCallback(async (action: DocumentAction) => {
    if (!activeDoc || exporting) return;
    setExporting(action);
    try {
      const { performDocumentAction } = await import('@/lib/document-export');
      const result = await performDocumentAction(activeDoc, action, notify);
      if (action === 'email' && result) { setEmailSeed({ title: activeDoc.title, html: result }); navigate('email'); }
    } catch (error) { console.error('Document action failed:', error); notify(errorMessage(error), true); }
    finally { setExporting(null); }
  }, [activeDoc, exporting, notify, navigate]);

  const importDocument = useCallback((text: string, filename: string) => {
    store.createDocument(text, filename);
    setFileLocation('local');
    navigate('markdown');
    const saved = useStudioStore.getState().saved;
    notify(saved ? `Imported ${filename}. Find it in My files > On this device.` : `Opened ${filename}, but browser storage failed. Download a copy to keep it.`, !saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, notify]);

  const importFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    try {
      if (!/\.(?:md|markdown|txt)$/i.test(file.name)) throw new Error('Choose a Markdown (.md, .markdown) or text (.txt) file.');
      if (file.size > MAX_CHARACTERS * 4) throw new Error('This file is too large. Documents support up to 100,000 characters.');
      const text = await file.text();
      if (text.length > MAX_CHARACTERS) throw new Error('This file exceeds the 100,000 character document limit.');
      importDocument(text, file.name);
    } catch (error) { notify(errorMessage(error), true); }
    finally { if (fileInput.current) fileInput.current.value = ''; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importDocument, notify]);

  const insertBlock = useCallback((block: string) => {
    if (editor.current) editor.current.insert(block);
    else store.updateMarkdown(`${markdownRef.current}${block}`);
    if (store.layout === 'preview') store.setLayout('split');
    navigate('markdown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, store.layout]);

  const jumpTo = useCallback((id: string) => {
    if (view === 'markdown' && layout === 'source') store.setLayout('split');
    setSidebarOpen(false);
    requestAnimationFrame(() => {
      const container = view === 'reader' ? readerScroll.current : previewScroll.current;
      const target = container?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, layout]);

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
      const meta = event.ctrlKey || event.metaKey;
      if (meta && event.key.toLowerCase() === 'k') { event.preventDefault(); setPaletteOpen((open) => !open); return; }
      if (meta && event.key === '\\') { event.preventDefault(); store.toggleZen(); return; }
      if (meta && event.key.toLowerCase() === 's') { event.preventDefault(); if (view === 'email') { window.dispatchEvent(new Event('mailmark-save-email')); return; } const ok = store.retrySave(); notify(ok ? 'Draft saved on this device.' : useStudioStore.getState().storageError, !ok); return; }
      if (event.key === 'Escape') { setSidebarOpen(false); return; }
      if (typing || paletteOpen) return;
      if (event.key === '/') { event.preventDefault(); setPaletteOpen(true); }
    };
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify, paletteOpen, view]);

  function downloadWorkspace() {
    const { documents, folders, activeId } = useStudioStore.getState();
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 2, documents, folders, activeId }, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'mailmark-workspace.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!ready || !booted) return <main className="flex h-dvh items-center justify-center gap-2.5 bg-canvas">
    <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground"><PenLine className="size-4" /></span>
    <strong className="text-[13px] font-semibold tracking-[-0.02em]">MailMark <span className="font-normal text-muted-foreground">Studio</span></strong>
    <LoaderCircle className="spinning size-3.5 text-muted-foreground" aria-label="Loading workspace" />
  </main>;

  const documentTitle = view === 'files' ? 'My files' : view === 'email' ? 'Email studio' : activeDoc?.title || (readerLoading ? 'Opening document…' : 'Document unavailable');
  const showSidebar = !zen;
  const sidebar = <Sidebar view={view} outline={outline} activeHeading={activeHeading}
    saved={saved} saveStatus={saveStatus} onNotice={notify} savedAt={savedAt} onSelect={selectDocument} onCreate={createDocument}
    onHistory={(id) => { setSidebarOpen(false); setHistoryId(id); }}
    onNavigate={navigate} onJump={jumpTo} onClose={() => setSidebarOpen(false)} />;

  return <TooltipProvider delayDuration={400}>
    <div className="flex h-dvh w-full overflow-hidden bg-canvas text-foreground">
      <aside aria-label="Workspace sidebar" aria-hidden={!showSidebar} inert={!showSidebar}
        className={cn('hidden shrink-0 border-r border-border bg-sidebar transition-[width,opacity] duration-150 ease-snappy md:block',
          showSidebar ? 'w-64 opacity-100' : 'w-0 overflow-hidden border-r-0 opacity-0')}>{sidebar}</aside>

      <DialogPrimitive.Root open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] md:hidden" />
          <DialogPrimitive.Content aria-describedby={undefined}
            onCloseAutoFocus={(event) => { event.preventDefault(); navigationTrigger.current?.focus(); }}
            className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-sidebar outline-none md:hidden">
            <DialogPrimitive.Title className="sr-only">Workspace navigation</DialogPrimitive.Title>
            {sidebar}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[52px] shrink-0 items-center gap-1.5 border-b border-border bg-surface px-2.5">
          <Button ref={navigationTrigger} variant="ghost" size="icon-sm" className="shrink-0 md:hidden" onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label="Toggle navigation" aria-expanded={sidebarOpen}><Menu className="size-4" /></Button>
          <IconTip label={zen ? 'Exit Zen mode (⌘\\)' : 'Zen mode (⌘\\)'}>
            <Button variant="ghost" size="icon-sm" className="hidden md:inline-flex" onClick={store.toggleZen}
              aria-label={zen ? 'Exit Zen mode' : 'Enter Zen mode'} aria-pressed={zen}>
              {zen ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </Button>
          </IconTip>

          <div className="mx-1 hidden h-4 w-px bg-border md:block" />

          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {view === 'email' || view === 'files'
              ? <span className="flex min-w-0 items-center gap-1.5">{view === 'files' ? <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" /> : <Mail className="size-3.5 shrink-0 text-muted-foreground" />}<span className="truncate text-[12.5px] font-medium">{documentTitle}</span></span>
              : view === 'reader'
                ? <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-medium">{documentTitle}</span>
                  {shared && <span className="hidden shrink-0 rounded border border-accent-line bg-accent-soft px-1 py-px text-[9.5px] font-medium text-primary sm:inline">snapshot</span>}
                </span>
                : <DocumentTitle key={activeId} id={activeId} title={activeDraft?.title ?? ''} onRename={store.renameDocument} />}
            {view === 'markdown' && <span className="hidden shrink-0 rounded border border-border px-1 py-px font-mono text-[9.5px] text-faint sm:inline">.md</span>}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {view !== 'files' && <Button variant="ghost" size="sm" onClick={() => navigate('files')} aria-label="My files"><FolderOpen className="size-4" /><span className="hidden sm:inline">Files</span></Button>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label="Workspace tools"><MoreHorizontal className="size-4" /><span className="hidden sm:inline">Tools</span></Button></DropdownMenuTrigger>
              <DropdownMenuContent className="w-60">
                <DropdownMenuLabel>Workspace tools</DropdownMenuLabel>
                <DropdownMenuItem onSelect={downloadWorkspace}><Download className="size-4" />Backup local workspace</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => backupInput.current?.click()}><FolderOpen className="size-4" />Import workspace backup</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate('files', 'local')}><FolderOpen className="size-4" />My files</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => fileInput.current?.click()}><FolderOpen className="size-4" />Import Markdown file</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate('files', 'drive')}><FolderOpen className="size-4" />Google Drive files</DropdownMenuItem>
                <DropdownMenuItem disabled={view !== 'markdown'} onSelect={() => setHistoryId(activeId)}><History className="size-4" />Version history</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setPaletteOpen(true)}><Command className="size-4" />Search actions & documents</DropdownMenuItem>
                <DropdownMenuItem onSelect={store.toggleTheme}>{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}Switch to {theme === 'dark' ? 'light' : 'dark'} mode</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setHelpOpen(true)}><HelpCircle className="size-4" />Quick guide</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {(view === 'markdown' || view === 'reader') && <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" size="sm" aria-label="Export document" disabled={Boolean(exporting)}>
                    {exporting ? <LoaderCircle className="spinning size-3.5" /> : <Download className="size-3.5" />}
                    <span className="hidden sm:inline">{exporting ? 'Preparing…' : 'Download'}</span><ChevronDown className="size-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56">
                  <DropdownMenuLabel>Take your work with you</DropdownMenuLabel>
                  {exportActions.map(({ action, label, detail, icon: Icon }) => <DropdownMenuItem key={action} onSelect={() => void exportDocument(action)}
                    disabled={!canExport || Boolean(exporting) || (['docx', 'markdown', 'email'].includes(action) && !activeDoc?.markdown.trim())}>
                    <Icon className="size-3.5 text-muted-foreground" /><span className="flex-1">{label}</span>
                    {detail && <small className="font-mono text-[9.5px] text-faint">{detail}</small>}
                  </DropdownMenuItem>)}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void exportDocument('print')} disabled={!canExport || Boolean(exporting)}>
                    <Printer className="size-3.5 text-muted-foreground" /><span className="flex-1">Print document</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button size="sm" onClick={share} aria-label="Share document" disabled={!canShare}>
                <Share2 className="size-3.5" /><span>Share</span>
              </Button>
            </>}
            <AccountMenu account={googleAccount} onFiles={() => navigate('files', 'drive')} />
          </div>
        </header>

        {view === 'markdown' && <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border bg-surface px-2.5">
          <Segmented value={effectiveLayout} onChange={store.setLayout} options={compact ? layouts.filter(item => item.id !== 'split') : layouts} label="Editor layout" />
          {layout !== 'preview' && <>
            <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />
            <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="Markdown formatting">
              {tools.map(({ action, label, icon: Icon, divider }) => <IconTip key={action} label={label}>
                <button type="button" aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current?.format(action)}
                  className={cn('grid size-6 shrink-0 place-items-center rounded text-muted-foreground transition-colors duration-150 ease-snappy hover:bg-elevated hover:text-foreground', divider && 'ml-1')}>
                  <Icon className="size-3.5" />
                </button>
              </IconTip>)}
            </div>
          </>}
          <button type="button" onClick={() => setPaletteOpen(true)} aria-label="Open command palette"
            className="ml-auto hidden shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 font-mono text-[9.5px] text-faint transition-colors duration-150 ease-snappy hover:border-border-strong hover:text-foreground sm:flex">
            <Command className="size-2.5" />K
          </button>
        </div>}

        <main className="flex min-h-0 flex-1 flex-col">
          <input type="file" ref={backupInput} accept=".json" hidden aria-label="Import workspace backup" onChange={async event => {
            const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
            try {
              if (file.size > 20000000) throw new Error('Workspace backups must be smaller than 20 MB.');
              const count = useStudioStore.getState().importBackup(JSON.parse(await file.text()));
              navigate('markdown');
              notify(useStudioStore.getState().saved ? count + ' documents imported. Existing work is preserved.' : 'Backup imported in memory. Browser storage failed; keep your original backup.', !useStudioStore.getState().saved);
            } catch (error) { notify(errorMessage(error), true); }
          }} />
          <input type="file" ref={fileInput} accept=".md,.markdown,.txt" hidden aria-label="Import Markdown file" onChange={(event) => void importFile(event.target.files?.[0])} />
          {saveStatus === 'error' && <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-warning/25 bg-warning/10 px-3 py-1.5 text-[11px] text-warning">
            <CircleAlert className="size-3 shrink-0" />{storageError || 'Your browser could not save this draft.'}
            <Button size="sm" variant="outline" className="shrink-0" onClick={() => store.retrySave()}>Retry save</Button>
            <Button size="sm" variant="outline" className="shrink-0" onClick={downloadWorkspace}>Backup workspace</Button>
          </div>}

          {view === 'markdown' && activeDraft && <WorkspaceContext document={activeDraft} onSelect={selectDocument} onNotice={notify} />}
          <div className="min-h-0 flex-1">
            {view === 'files'
              ? <FilesPanel documents={documents} activeId={activeId} location={fileLocation} onLocation={location => navigate('files', location)}
                onImport={() => fileInput.current?.click()} onCreate={createDocument} onOpen={selectDocument}
                drive={<GoogleDriveFiles account={googleAccount} onImport={importDocument} />} />
              : view === 'email'
              ? <div className="h-full overflow-y-auto"><EmailStudio theme={theme} seed={emailSeed} onSeedConsumed={consumeEmailSeed} notify={notify} /></div>
              : view === 'reader'
                ? readerLocked ? <UnlockSnapshot busy={readerLoading} error={readerError} onUnlock={(password) => openReader(window.location.href, password)} onCancel={() => navigate('markdown')} />
                : <Reader document={readerDoc} theme={theme} loading={readerLoading} error={readerError} shared={shared}
                  font={readerFont} width={readerWidth} size={readerSize} scrollRef={readerScroll}
                  onFont={store.setReaderFont} onWidth={store.setReaderWidth} onSize={store.setReaderSize}
                  onRetry={() => openReader(window.location.href)}
                  onOpenWorkspace={() => navigate('markdown')}
                  onEditCopy={() => {
                    if (!readerDoc?.markdown) return;
                    store.createDocument(readerDoc.markdown);
                    navigate('markdown');
                    notify('A new editable copy was added to your library.');
                  }}
                  onPrint={() => void exportDocument('print')} onNotice={notify} />
                : <Editor value={markdown} preview={previewDoc} theme={theme} layout={effectiveLayout} syncScroll={syncScroll} overLimit={overLimit}
                  onChange={store.updateMarkdown} onToggleTask={(index) => store.updateMarkdown(toggleTask(markdown, index))}
                  onSyncScroll={store.setSyncScroll}
                  onNotice={notify} onOpenDocument={selectDocument} onImport={(file) => void importFile(file)} editorRef={editor} previewRef={previewScroll}
                  onClear={() => { if (window.confirm('Clear this draft? Download Markdown first to keep a copy.')) store.updateMarkdown(''); }} />}
          </div>

          <footer className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-border bg-surface px-3 text-[10.5px] text-muted-foreground">
            <div className="flex items-center gap-3">
              {view === 'files' ? <span>{documents.length} local {documents.length === 1 ? 'document' : 'documents'}</span> : <><span>{stats.words.toLocaleString()} words</span>
              <span className={cn(overLimit && 'font-medium text-destructive')}>
                {stats.characters.toLocaleString()} <span className="text-faint">/ 100,000</span>
              </span>
              <span className="hidden items-center gap-1 sm:flex"><Clock3 className="size-2.5" />{stats.readingMinutes} min read</span></>}
            </div>
            <span className="flex items-center gap-1.5">
              {view === 'files' ? 'My files' : view === 'reader' ? (shared ? 'Immutable snapshot' : 'Reader')
                : view === 'email' ? 'Email draft'
                  : syncScroll && layout === 'split' ? 'Scroll sync on' : 'Editor'}
            </span>
          </footer>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} documents={documents} activeId={activeId}
        view={view} layout={layout} theme={theme} zen={zen}
        onView={navigate} onLayout={store.setLayout} onTheme={store.setTheme} onZen={store.toggleZen}
        onSelectDocument={selectDocument} onCreateDocument={createDocument} onHistory={() => setHistoryId(activeId)}
        onInsert={insertBlock} onExport={(action) => void exportDocument(action)} />

      <ShareDialog key={shareUrl} url={shareUrl} markdown={activeDoc?.markdown ?? ''} onClose={closeShare} />
      {cloudShareOpen && activeDoc && <CloudShareDialog key={activeId} document={activeDoc} managed={activeDraft?.share}
        onClose={() => setCloudShareOpen(false)} onManaged={share => {
          store.setDocumentShare(activeId, share);
          if (!useStudioStore.getState().saved) notify('The sharing keys could not be saved in this browser. Copy the private management link to keep control of your share.', true);
        }} onSnapshot={() => {
          try { setShareUrl(createSnapshot(activeDoc.markdown, window.location.href)); setCloudShareOpen(false); }
          catch (error) { notify(errorMessage(error), true); }
        }} />}
      {historyDocument && <VersionHistory key={historyDocument.id} document={historyDocument} saved={saved} onClose={() => setHistoryId(null)}
        onSave={() => { store.saveVersion(historyDocument.id); notify(useStudioStore.getState().saved ? 'Current version saved.' : 'Version could not be saved to this browser. Download your document.', !useStudioStore.getState().saved); }}
        onRestore={(versionId) => {
          try {
            store.restoreVersion(historyDocument.id, versionId); navigate('markdown'); setHistoryId(null);
            notify(useStudioStore.getState().saved ? 'Version restored. Your previous draft is kept in history.' : 'Restored in memory, but browser storage failed. Download your document.', !useStudioStore.getState().saved);
          } catch (error) { notify(errorMessage(error), true); }
        }} onCopy={(text, title) => { const id = store.createDocument(text); store.renameDocument(id, `${title} (recovered)`); navigate('markdown'); setHistoryId(null); notify('Version opened as a new document.'); }} />}
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}><DialogContent>
        <DialogHeader><DialogTitle>A quick guide to MailMark</DialogTitle><DialogDescription>Write, read, and share without creating an account.</DialogDescription></DialogHeader>
        <ol className="space-y-4 text-sm">
          <li><strong>1. Write your document.</strong><p className="mt-1 text-muted-foreground">Choose New document. Type in Write, use formatting buttons, or choose Side by side to see the finished result.</p></li>
          <li><strong>2. Read or download.</strong><p className="mt-1 text-muted-foreground">Reader gives you a clean reading view. Download offers PDF, Word, Markdown, and HTML.</p></li>
          <li><strong>3. Share a cloud copy.</strong><p className="mt-1 text-muted-foreground">Share creates a short link with a visible QR code. Choose view-only or editable access. Open the shared document to save updates to the same link, and keep its private management link. Offline snapshots remain available, including password protection.</p></li>
          <li><strong>4. Recover earlier work.</strong><p className="mt-1 text-muted-foreground">Open Tools → Version history to preview, restore, or copy an earlier version. Drafts and history stay in this browser; download important work as a backup.</p></li>
        </ol>
        <p className="rounded-md bg-elevated p-3 text-xs text-muted-foreground">Open My files to find imported documents under On this device, or choose Google Drive to browse uploaded and selected files. Tools contains theme settings and more actions. Press Ctrl+K (Cmd+K on Mac) to search actions.</p>
        <Button onClick={() => setHelpOpen(false)}>Got it</Button>
      </DialogContent></Dialog>

      {notification && <div role={notification.error ? 'alert' : 'status'}
        className={cn('fixed right-3 bottom-3 z-[60] flex max-w-sm items-start gap-2 rounded-lg border px-3 py-2 text-[11.5px] shadow-xl',
          notification.error ? 'border-destructive/30 bg-destructive/10 text-destructive' : 'border-border-strong bg-elevated text-foreground')}>
        {notification.error ? <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> : <Check className="mt-0.5 size-3.5 shrink-0 text-success" />}
        <span className="flex-1 leading-relaxed">{notification.message}</span>
        <button type="button" aria-label="Dismiss notification" onClick={() => setNotification(null)}
          className="rounded p-0.5 opacity-60 transition-opacity duration-150 ease-snappy hover:opacity-100"><X className="size-3" /></button>
      </div>}
    </div>
  </TooltipProvider>;
}
