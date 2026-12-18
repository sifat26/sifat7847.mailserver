'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useGoogleAccount } from '@/hooks/use-google-account';
import { emptyVault, noteLinks, noteTags, resolveNote, validVault, moveVaultFolder, preserveVaultLinks, type VaultData } from '@/lib/vault';
import MarkdownView from './markdown-view';
import VaultAttachments from './vault-attachments';
import VaultFileDropzone from './vault-file-dropzone';
import CloudShareDialog from './cloud-share-dialog';
import { Share2, LockKeyhole } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

export default function VaultWorkspace() {
  const account = useGoogleAccount();
  const owner = account.session?.user?.id;
  const [data, setData] = useState<VaultData>(emptyVault);
  const [revision, setRevision] = useState(0);
  const [active, setActive] = useState('');
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [folderAction, setFolderAction] = useState<'create' | 'move' | null>(null);
  const [folderPath, setFolderPath] = useState('');
  const [folderError, setFolderError] = useState('');
  const [status, setStatus] = useState('Sign in to open your vault.');
  const [loaded, setLoaded] = useState(false);
  const [cacheFailed, setCacheFailed] = useState(false);
  const [loadedOwner, setLoadedOwner] = useState('');
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [graph, setGraph] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const workingRef = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const saving = useRef(false);
  const generation = useRef(0);
  const editVersion = useRef(0);
  const liveNotes = data.notes.filter(item => !item.deletedAt);
  const trashedNotes = data.notes.filter(item => item.deletedAt);
  const note = liveNotes.find(item => item.id === active);
  const key = owner ? `mailmark-vault-${owner}` : '';
  const tags = useMemo(() => [...new Set(data.notes.filter(item => !item.deletedAt).flatMap(item => noteTags(item.markdown)))], [data]);

  const load = useCallback(async () => {
    const current = generation.current;
    const version = editVersion.current;
    const response = await fetch('/api/vault', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (!validVault(result.data) || !Number.isSafeInteger(result.revision)) throw new Error('Invalid cloud vault response.');
    if (current !== generation.current || version !== editVersion.current) return;
    setData(result.data); setRevision(result.revision); setLoaded(true); setDirty(false); setConflict(false); setStatus('Synced');
    setActive(previous => result.data.notes.some((item: { id: string; deletedAt?: number }) => item.id === previous && !item.deletedAt) ? previous : result.data.notes.find((item: { deletedAt?: number }) => !item.deletedAt)?.id || '');
  }, []);

  useEffect(() => {
    generation.current++; setLoaded(false); setLoadedOwner(owner || ''); setData(emptyVault()); setActive(''); setDirty(false); setConflict(false); setSelected([]); setFolder(''); setQuery(''); setShareOpen(false);
    if (!owner) return;
    try {
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      if (cached && validVault(cached.data) && Number.isSafeInteger(cached.revision) && cached.dirty) {
        setData(cached.data); setRevision(cached.revision); setDirty(true); setLoaded(true); setActive(cached.data.notes.find((item: { deletedAt?: number }) => !item.deletedAt)?.id || '');
        setStatus('Restored unsynced changes'); return;
      }
    } catch (error) { console.error('Vault cache read failed', error); setStatus('Local recovery unavailable. Loading cloud copy.'); }
    void load().catch(error => setStatus(error.message));
    return () => { generation.current++; };
  }, [owner, key, load]);

  useEffect(() => {
    if (!loaded || !key || loadedOwner !== owner) return;
    try { localStorage.setItem(key, JSON.stringify({ data, revision, dirty })); setCacheFailed(false); }
    catch (error) { setCacheFailed(true); console.error('Vault cache failed', error); setStatus('Local backup failed. Download a backup before closing.'); }
  }, [data, revision, dirty, key, loaded, loadedOwner, owner]);

  const sync = useCallback(async () => {
    if (!loaded || !owner || loadedOwner !== owner || saving.current || conflict) return;
    if (!dirty) { await load().catch(error => setStatus(error.message)); return; }
    saving.current = true;
    const current = generation.current;
    const version = editVersion.current;
    setStatus('Syncing...');
    try {
      const response = await fetch('/api/vault', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-MailMark-Request': '1' }, body: JSON.stringify({ revision, data }), signal: AbortSignal.timeout(20000) });
      const result = await response.json();
      if (current !== generation.current) return;
      if (response.status === 409) setConflict(true);
      if (!response.ok) throw new Error(result.error);
      setRevision(result.revision);
      setDirty(editVersion.current !== version);
      setStatus(editVersion.current === version ? 'Synced' : 'Changes waiting to sync');
    } catch (error) { if (current === generation.current) setStatus(error instanceof Error ? error.message : 'Sync failed. Local changes retained.'); }
    finally { saving.current = false; }
  }, [loaded, loadedOwner, owner, dirty, conflict, revision, data, load]);

  useEffect(() => {
    if (!dirty || conflict) return;
    const timeout = setTimeout(() => void sync(), 1500);
    return () => clearTimeout(timeout);
  }, [dirty, conflict, sync]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void sync(); };
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); };
  }, [sync]);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function change(next: VaultData): boolean {
    next = preserveVaultLinks(dataRef.current, next);
    if (!validVault(next) || new TextEncoder().encode(JSON.stringify(next)).length > 1500000) { setStatus('Change exceeds vault limits: 500 notes including Trash, 200 folders, 100,000 characters per note, 1.5 MB total. Previous content preserved.'); return false; }
    editVersion.current++; dataRef.current = next; setData(next); setDirty(true); setStatus('Changes waiting to sync'); return true;
  }
  function trashNotes(ids: string[]) {
    const next = { ...dataRef.current, notes: dataRef.current.notes.map(item => ids.includes(item.id) ? { ...item, deletedAt: Date.now() } : item) };
    if (change(next)) { setSelected([]); if (ids.includes(active)) setActive(next.notes.find(item => !item.deletedAt)?.id || ''); }
  }
  async function importNotes(files: File[]) {
    if (workingRef.current || !files.length) return;
    workingRef.current = true; setWorking(true);
    const current = generation.current;
    const imported = []; const errors: string[] = [];
    for (const file of files) {
      try {
        if (!/\.(md|markdown|txt)$/i.test(file.name)) throw new Error('Use the attachments drop zone for other file types.');
        if (file.size > 400000) throw new Error('File is too large.');
        const markdown = await file.text();
        if (markdown.length > 100000) throw new Error('Maximum 100,000 characters per note.');
        imported.push({ id: crypto.randomUUID(), title: file.name.replace(/\.(md|markdown|txt)$/i, '').slice(0, 200) || 'Imported note', folder, markdown });
      } catch (error) { errors.push(`${file.name}: ${error instanceof Error ? error.message : 'Import failed.'}`); }
    }
    if (current !== generation.current) { workingRef.current = false; setWorking(false); return; }
    const next = { ...dataRef.current, notes: [...dataRef.current.notes, ...imported] };
    if (!validVault(next) || new TextEncoder().encode(JSON.stringify(next)).length > 1500000) errors.push('Batch exceeds vault limits. No notes were imported.');
    else if (imported.length) { change(next); setActive(imported[0].id); setGraph(false); }
    setStatus(errors.length ? errors.join(' ') : `${imported.length} notes imported. Waiting to sync.`); workingRef.current = false; setWorking(false);
  }
  async function formatNotes(ids: string[]) {
    if (workingRef.current) return;
    workingRef.current = true; setWorking(true); const current = generation.current; const originals = dataRef.current.notes.filter(item => ids.includes(item.id));
    try {
      const { formatCode } = await import('@/lib/format-code');
      const formatted = await Promise.all(originals.map(async item => ({ ...item, markdown: await formatCode(item.markdown, 'note.md') })));
      if (current !== generation.current) return;
      if (originals.some(item => dataRef.current.notes.find(latest => latest.id === item.id)?.markdown !== item.markdown)) throw new Error('Notes changed during formatting. Retry to preserve your edits.');
      const next = { ...dataRef.current, notes: dataRef.current.notes.map(item => { const result = formatted.find(value => value.id === item.id); return result ? { ...item, markdown: result.markdown } : item; }) };
      if (!validVault(next) || new TextEncoder().encode(JSON.stringify(next)).length > 1500000) throw new Error('Formatted notes exceed vault limits. Original notes preserved.');
      change(next);
    } catch (error) { if (current === generation.current) setStatus(error instanceof Error ? error.message : 'Formatting failed. Original notes preserved.'); }
    finally { workingRef.current = false; setWorking(false); }
  }
  function create(title = 'Untitled note') {
    const item = { id: crypto.randomUUID(), title, folder, markdown: `# ${title}\n\n` };
    if (change({ ...dataRef.current, notes: [...dataRef.current.notes, item] })) { setActive(item.id); setGraph(false); }
  }
  function backup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'mailmark-vault.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const backlinks = note ? liveNotes.filter(item => noteLinks(item.markdown).some(target => resolveNote(liveNotes, target)?.id === note.id)) : [];
  const filtered = liveNotes.filter(item => (!folder || item.folder === folder || item.folder.startsWith(folder + '/')) &&
    `${item.title}\n${item.markdown}`.toLowerCase().includes(query.toLowerCase()));
  const renderedGeneration = generation.current;

  return <main className="flex min-h-dvh flex-col bg-canvas text-foreground md:h-dvh">
    <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-5 py-4">
      <div className="w-full min-w-0 md:w-auto md:flex-1"><Link href="/" className="text-xs text-muted-foreground hover:text-primary">MailMark Studio / Back to Studio</Link><h1 className="text-xl font-semibold">Private vault</h1><p className="text-xs text-muted-foreground">Your notes and files, organized in one place.</p></div>
      <div className="rounded-lg border border-border px-3 py-2"><p className="text-[11px] text-muted-foreground">Automatic cloud sync</p><span role="status" className="text-sm">{status}</span></div>
      <Button variant="outline" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'} mode</Button>
      {owner ? <Button variant="outline" onClick={() => void account.signOut()}>Sign out</Button> : <Button disabled={account.loading || account.busy} onClick={() => void account.signIn()}>Sign in with Google</Button>}
    </header>
    {cacheFailed && dirty && <p role="alert" className="border-b border-warning/30 bg-warning/10 px-5 py-3 text-sm text-warning">Browser recovery storage failed. Keep this tab open until Synced, or download a backup from workspace tools.</p>}
    {account.error && <p role="alert" className="p-3 text-destructive">{account.error}</p>}
    {!loaded || !owner || loadedOwner !== owner ? <section className="p-8"><h2 className="text-xl">Your connected knowledge workspace</h2><p className="mt-3">Organize notes into folders, connect them with [[wiki links]], and sync privately across devices.</p>{owner && <Button onClick={() => void load().catch(error => setStatus(error.message))}>Retry loading</Button>}</section> : <>
      {conflict && <div role="alert" className="flex flex-wrap gap-3 border-b border-border p-3"><p>Cloud changes conflict with this device. Your local copy is preserved.</p><Button onClick={backup}>Download local backup</Button><Button variant="outline" onClick={() => { if (window.confirm('Replace this device copy with the cloud version? Download your backup first.')) void load().catch(error => setStatus(error.message)); }}>Load cloud version</Button></div>}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="w-full shrink-0 space-y-4 border-b border-border bg-surface p-4 md:w-80 md:overflow-auto md:border-r md:border-b-0">
          <div><h2 className="font-semibold">Notes library <span className="text-sm font-normal text-muted-foreground">({liveNotes.length})</span></h2><p className="mt-1 text-xs text-muted-foreground">Create a note or import text files to start writing.</p></div>
          <div className="flex flex-wrap gap-2"><Button onClick={() => create()}>New note</Button><Button variant="outline" onClick={() => { setFolderPath(folder ? folder + '/' : ''); setFolderError(''); setFolderAction('create'); }}>New folder</Button></div>
          <label className="block text-xs font-medium">Search notes<input aria-label="Search vault" placeholder="Search by title, content, or #tag" value={query} onChange={event => setQuery(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-canvas p-2 text-sm" /></label>
          <label className="block text-xs font-medium">Filter by folder<select aria-label="Browse folder" value={folder} onChange={event => setFolder(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-canvas p-2 text-sm"><option value="">All notes</option>{data.folders.map(path => <option key={path}>{path}</option>)}</select></label>
          {folder && <div className="flex gap-2"><Button variant="ghost" onClick={() => { setFolderPath(folder); setFolderError(''); setFolderAction('move'); }}>Rename / move folder</Button><Button variant="ghost" onClick={() => {
            if (data.notes.some(item => item.folder === folder || item.folder.startsWith(folder + '/')) || data.folders.some(path => path.startsWith(folder + '/'))) { setStatus('Move notes and remove subfolders before deleting this folder.'); return; }
            change({ ...data, folders: data.folders.filter(path => path !== folder) }); setFolder('');
          }}>Remove folder</Button></div>}
          <div className="flex flex-wrap gap-1">{tags.map(tag => <button key={tag} onClick={() => setQuery(`#${tag}`)} className="rounded bg-elevated px-2 text-xs">#{tag}</button>)}</div>
          <VaultFileDropzone title="Drop notes here" description={`Turn text files into editable notes in ${folder || 'Vault root'}.`} hint="MD, MARKDOWN, TXT · Multiple files · 100,000 characters per note" accept=".md,.markdown,.txt" label="Import multiple notes" busy={working} onFiles={files => void importNotes(files)} />
          <div className="border-t border-border pt-3"><h3 className="text-sm font-medium">Your notes</h3><p className="text-xs text-muted-foreground">Click a title to open it. Use checkboxes to manage several notes.</p><div className="mt-2 flex flex-wrap gap-2"><Button variant="ghost" disabled={!filtered.length} onClick={() => setSelected(filtered.map(item => item.id))}>Select visible</Button>{selected.length > 0 && <Button variant="ghost" onClick={() => setSelected([])}>Clear selection</Button>}</div></div>
          {selected.length > 0 && <div className="space-y-2 rounded border border-border p-2"><p className="text-xs">{selected.length} selected</p><select aria-label="Move selected notes" value="" onChange={event => { const destination = event.target.value === '__root' ? '' : event.target.value; change({ ...data, notes: data.notes.map(item => selected.includes(item.id) ? { ...item, folder: destination } : item) }); }} className="w-full bg-surface p-2">          <option value="" disabled>Move selected...</option><option value="__root">Vault root</option>{data.folders.map(path => <option key={path}>{path}</option>)}</select><Button variant="outline" disabled={working} onClick={() => void formatNotes(selected)}>Format selected</Button><Button variant="outline" onClick={() => trashNotes(selected)}>Move selected to Trash</Button></div>}
          <nav aria-label="Vault notes" className="max-h-44 overflow-auto md:max-h-none">{filtered.map(item => <div key={item.id} className="flex items-center"><input type="checkbox" aria-label={`Select ${item.title}`} checked={selected.includes(item.id)} onChange={event => setSelected(event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))} /><button onClick={() => { setActive(item.id); setGraph(false); }} className={`block min-w-0 flex-1 truncate rounded p-2 text-left ${active === item.id ? 'bg-accent-soft text-primary' : ''}`}>{item.title}<small className="block text-muted-foreground">{item.folder || 'Vault root'}</small></button></div>)}</nav>
          {!filtered.length && <p className="rounded-lg bg-canvas p-3 text-sm text-muted-foreground">{liveNotes.length ? 'No matching notes. Change the search or folder filter.' : 'No notes yet. Choose New note or drop text files above.'}</p>}
          <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">More tools & backups</summary><div className="mt-3 space-y-4 text-xs text-muted-foreground">
          <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Trash · {trashedNotes.length}</summary><p className="mt-2 text-xs text-muted-foreground">Deleted notes keep their IDs and private sharing shortcuts. Restore them here. Trash counts toward storage limits.</p>{trashedNotes.map(item => <div key={item.id} className="mt-2 flex min-w-0 items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm">{item.title}</span><Button size="sm" variant="outline" onClick={() => { change({ ...dataRef.current, notes: dataRef.current.notes.map(note => note.id === item.id ? { ...note, deletedAt: undefined } : note) }); }}>Restore</Button></div>)}</details>
          <div><Button variant="outline" aria-pressed={graph} onClick={() => setGraph(!graph)}>{graph ? 'Back to editor' : 'Graph'}</Button><p className="mt-1">Explore connections between notes using [[wiki links]].</p></div>
          <div><Button variant="outline" onClick={() => create(new Date().toLocaleDateString('en-CA'))}>Daily note</Button><p className="mt-1">Create a new note titled with today's date.</p></div>
          <div><Button variant="outline" onClick={() => void sync()}>Sync now</Button><p className="mt-1">Changes save automatically. Use this to check for cloud updates.</p></div>
          <div><Button variant="outline" onClick={backup}>Download backup</Button><p className="mt-1">Save notes, folders, and private sharing keys as JSON. Keep backups private. Attachments are downloaded separately.</p></div>
          <label className="block text-xs text-muted-foreground">Restore vault backup<p className="mt-1">Replaces all current notes and folders after confirmation.</p><input type="file" accept=".json" aria-label="Restore vault backup" className="mt-2 block max-w-full" onChange={async event => {
            const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
            if (!file.name.toLowerCase().endsWith('.json')) { void importNotes([file]); return; }
            const current = generation.current;
            try {
              if (file.size > 1500000) throw new Error('Import must be smaller than 1.5 MB.');
              const text = await file.text();
              if (current !== generation.current) return;
              if (file.name.endsWith('.json')) {
                const imported: unknown = JSON.parse(text); if (!validVault(imported)) throw new Error('Invalid vault backup.');
                if (window.confirm('Replace this vault with the imported backup? Download your current backup first.')) { change(imported); setActive(imported.notes[0]?.id || ''); }
              } else {
                if (text.length > 100000) throw new Error('Notes support up to 100,000 characters.');
                const item = { id: crypto.randomUUID(), title: file.name.replace(/\.(md|markdown)$/i, '').slice(0, 200) || 'Imported note', markdown: text, folder };
                change({ ...data, notes: [...data.notes, item] }); setActive(item.id);
              }
            } catch (error) { setStatus(error instanceof Error ? error.message : 'Import failed.'); }
          }} /></label></div></details>
        </aside>
        <section className="min-h-0 min-w-0 flex-1 p-4 md:overflow-auto md:p-6">
          {graph ? <><h2 className="text-xl font-semibold">Note graph</h2><p className="mb-4 mt-1 text-sm text-muted-foreground">Each dot is a note. Lines show wiki links. Click a note to open it.</p><svg viewBox="0 0 800 600" role="img" aria-label="Linked notes graph" className="max-h-[70vh] w-full">{liveNotes.map((item, index) => {
            const x = 400 + 270 * Math.cos(index / liveNotes.length * Math.PI * 2); const y = 300 + 230 * Math.sin(index / liveNotes.length * Math.PI * 2);
            return <g key={item.id}>{noteLinks(item.markdown).map(target => { const linked = resolveNote(data.notes, target); const end = liveNotes.findIndex(n => n.id === linked?.id); return end < 0 ? null : <line key={target} x1={x} y1={y} x2={400 + 270 * Math.cos(end / liveNotes.length * Math.PI * 2)} y2={300 + 230 * Math.sin(end / liveNotes.length * Math.PI * 2)} stroke="currentColor" opacity="0.2" />; })}<a href={`#${item.id}`} onClick={event => { event.preventDefault(); setActive(item.id); setGraph(false); }}><circle cx={x} cy={y} r="8" fill="currentColor" /><text x={x} y={y - 16} textAnchor="middle" fill="currentColor" fontSize="12">{item.title.slice(0, 30)}</text></a></g>;
          })}</svg></> : note ? <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4"><div><p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><LockKeyhole aria-hidden className="size-3.5" />{note.share ? 'Private note with a shared copy' : 'Private note'}</p><p className="mt-1 text-xs text-muted-foreground">Share a separate copy by link. Your vault and attachments stay private.</p></div><Button disabled={!note.markdown.trim() || !note.title.trim()} onClick={() => setShareOpen(true)}><Share2 aria-hidden className="size-4" />{note.share ? 'Manage sharing' : 'Share note'}</Button></div>
            <p className="mb-2 text-xs text-muted-foreground">Edit the title below. Use the folder menu to move this note.</p>
            <div className="mb-4 flex flex-wrap gap-2"><VaultTitle key={note.id} title={note.title} onRename={title => change({ ...dataRef.current, notes: dataRef.current.notes.map(item => item.id === note.id ? { ...item, title } : item) })} /><select aria-label="Move note to folder" value={note.folder} onChange={event => change({ ...data, notes: data.notes.map(item => item.id === note.id ? { ...item, folder: event.target.value } : item) })} className="bg-surface p-2"><option value="">Vault root</option>{data.folders.map(path => <option key={path}>{path}</option>)}</select><Button variant="outline" onClick={() => { const copy = { id: crypto.randomUUID(), title: note.title.slice(0, 194) + ' copy', folder: note.folder, markdown: note.markdown }; if (change({ ...dataRef.current, notes: [...dataRef.current.notes, copy] })) setActive(copy.id); }}>Duplicate</Button><Button variant="outline" onClick={() => trashNotes([note.id])}>Move to Trash</Button></div>
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-3"><Button variant="outline" disabled={working} onClick={() => void formatNotes([note.id])}>{working ? 'Processing...' : 'Format Markdown'}</Button><p className="text-xs text-muted-foreground">Tidy Markdown spacing and lists. Your changes save automatically.</p></div>
            <div className="grid gap-6 lg:grid-cols-2"><div className="min-w-0"><label htmlFor="vault-source" className="mb-2 block text-sm font-semibold">Write Markdown</label><p className="mb-3 text-xs text-muted-foreground">Use # for headings, **bold** for emphasis, and - for lists.</p><textarea maxLength={100000} id="vault-source" aria-label="Vault Markdown source" value={note.markdown} onChange={event => change({ ...data, notes: data.notes.map(item => item.id === note.id ? { ...item, markdown: event.target.value } : item) })} className="min-h-[50vh] w-full resize-y rounded-lg border border-border bg-surface p-3 font-mono text-sm" /></div><div className="min-w-0"><h2 className="mb-2 text-sm font-semibold">Live preview</h2><p className="mb-3 text-xs text-muted-foreground">See how your note looks as you type.</p><MarkdownView document={{ title: note.title, markdown: note.markdown, html: '' }} theme={theme} /></div></div>
            <section className="mt-6 border-t border-border pt-4"><Button variant="outline" size="sm" onClick={async () => { try { await navigator.clipboard.writeText('[[id:' + note.id + '|' + note.title.replace(/[|\[\]]/g, '') + ']]'); setStatus('Stable wiki link copied. Paste into another vault note.'); } catch { setStatus('Clipboard access failed. Allow access and retry.'); } }}>Copy wiki link</Button><h2 className="font-semibold">Linked notes</h2>{noteLinks(note.markdown).map(target => { const linked = resolveNote(data.notes, target); return <Button key={target} variant="ghost" onClick={() => linked ? setActive(linked.id) : create(target)}>{linked?.title || target}{!linked && ' (create)'}</Button>; })}<h2 className="mt-3 font-semibold">Backlinks</h2>{backlinks.length ? backlinks.map(item => <Button key={item.id} variant="ghost" onClick={() => setActive(item.id)}>{item.title}</Button>) : <p className="text-sm text-muted-foreground">No notes link here yet.</p>}</section>
          </> : <div className="rounded-2xl border border-border bg-surface px-6 py-10"><p className="text-xs font-medium uppercase tracking-wider text-primary">Getting started</p><h2 className="mt-2 text-2xl font-semibold">A home for your ideas</h2><p className="mt-3 max-w-lg text-sm text-muted-foreground">Create a note to write, or import Markdown and text files from the notes library. PDFs, images, and other files belong in Private attachments below.</p><Button className="mt-5" onClick={() => create()}>Create a note</Button><p className="mt-4 text-xs text-muted-foreground">Notes sync to your account automatically. Open a note by clicking its title in the library.</p></div>}
          <VaultAttachments key={owner} onInsert={note ? text => change({ ...data, notes: data.notes.map(item => item.id === note.id ? { ...item, markdown: item.markdown + text } : item) }) : undefined} />
          {shareOpen && note && <CloudShareDialog key={`${owner}-${note.id}`} document={{ title: note.title, markdown: note.markdown, html: '' }} managed={note.share} onClose={() => setShareOpen(false)} onManaged={share => { if (generation.current !== renderedGeneration) return; change({ ...dataRef.current, notes: dataRef.current.notes.map(item => item.id === note.id ? { ...item, share } : item) }); }} />}
        </section>
      </div>
    </>}
    <Dialog open={Boolean(folderAction)} onOpenChange={open => { if (!open) setFolderAction(null); }}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{folderAction === 'create' ? 'Create folder' : 'Rename or move folder'}</DialogTitle><DialogDescription>Use / between folder names to nest them. Notes and their links stay connected.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault();
          try {
            const path = folderPath.trim();
            if (!path) throw new Error('Enter a folder path.');
            const current = dataRef.current;
            if (folderAction === 'create' && current.folders.includes(path)) throw new Error('A folder already exists at that path.');
            const next = folderAction === 'create' ? { ...current, folders: [...current.folders, path] } : moveVaultFolder(current, folder, path);
            if (!validVault(next)) throw new Error('Use up to 200 characters with no empty segments, leading/trailing spaces or dot segments.');
            if (!change(next)) throw new Error('The vault storage limit was reached. Download a backup to keep your notes.');
            setFolder(path); setFolderAction(null);
          } catch (error) { setFolderError(error instanceof Error ? error.message : 'Folder action failed.'); }
        }}><label className="block text-sm">Folder path<input autoFocus required maxLength={200} value={folderPath} onChange={event => setFolderPath(event.target.value)} placeholder="Projects / Ideas" className="mt-2 h-10 w-full rounded-md border border-border bg-surface px-3" /></label>
          {folderError && <p role="alert" className="text-sm text-destructive">{folderError}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setFolderAction(null)}>Cancel</Button><Button type="submit">Save folder</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </main>;
}

function VaultTitle({ title, onRename }: { title: string; onRename: (title: string) => void }) {
  const [value, setValue] = useState(title);
  useEffect(() => setValue(title), [title]);
  return <input aria-label="Note title" maxLength={200} value={value} onChange={event => setValue(event.target.value)}
    onBlur={() => { const next = value.trim() || 'Untitled note'; onRename(next); setValue(next); }}
    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') setValue(title); }}
    className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 text-xl font-semibold focus:border-primary" />;
}
