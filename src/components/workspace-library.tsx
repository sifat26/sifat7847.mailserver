'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, Copy, FilePlus2, FileText, Folder, FolderInput, FolderPlus, History, MoreHorizontal, PenLine, RotateCcw, Search, Star, Trash2 } from 'lucide-react';
import { useStudioStore, folderTrail, type Draft } from '@/store/use-studio-store';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu';

type Operation = { kind: 'create' | 'rename' | 'document-rename' | 'folder-move' | 'document-move'; id?: string; parentId?: string | null };
type Filter = 'all' | 'favorites' | 'recent' | 'trash';

export default function WorkspaceLibrary({ onSelect, onHistory, onNotice }: {
  onSelect: (id: string) => void;
  onHistory: (id: string) => void;
  onNotice: (message: string, error?: boolean) => void;
}) {
  const store = useStudioStore();
  const { documents, folders, activeId } = store;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const active = documents.find(doc => doc.id === activeId);
  useEffect(() => {
    const ancestors = folderTrail(folders, active?.folderId).map(folder => folder.id);
    setCollapsed(previous => previous.filter(id => !ancestors.includes(id)));
  }, [activeId, active?.folderId]); // Folder visibility follows the active document.

  const live = documents.filter(doc => !doc.deletedAt);
  const visible = live.filter(doc => (filter !== 'favorites' || doc.favorite) &&
    (doc.title + '\n' + doc.markdown).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const liveFolders = folders.filter(folder => !folder.deletedAt);
  const trash = documents.filter(doc => doc.deletedAt);
  const trashFolders = folders.filter(folder => folder.deletedAt && (!folder.trashRootId || folder.id === folder.trashRootId));
  function begin(next: Operation, initial = '') { setError(''); setValue(initial); setOperation(next); }
  function act(action: () => void, message?: string) {
    try { action(); if (message) onNotice(message); }
    catch (failure) { onNotice(failure instanceof Error ? failure.message : 'The action failed.', true); }
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!operation) return;
    try {
      if (operation.kind === 'create') store.createFolder(value, operation.parentId);
      if (operation.kind === 'rename') store.renameFolder(operation.id!, value);
      if (operation.kind === 'document-rename') store.renameDocument(operation.id!, value);
      if (operation.kind === 'folder-move') store.moveFolder(operation.id!, value || null);
      if (operation.kind === 'document-move') store.moveDocument(operation.id!, value || null);
      setOperation(null);
      onNotice(useStudioStore.getState().saved ? 'Workspace updated.' : 'Updated in memory. Browser storage failed; download a backup.', !useStudioStore.getState().saved);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The action failed.'); }
  }
  function documentRow(doc: Draft) {
    return <li key={doc.id} className="min-w-0">
      <div className={cn('flex min-w-0 items-center rounded-md hover:bg-elevated', doc.id === activeId && 'bg-elevated')}>
        <button type="button" onClick={() => onSelect(doc.id)} aria-current={doc.id === activeId ? 'page' : undefined}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-[13px]">
          <FileText aria-hidden className={cn('size-3.5 shrink-0', doc.id === activeId ? 'text-primary' : 'text-faint')} />
          <span className="truncate">{doc.title}</span>{doc.favorite && <Star aria-label="Favorite" className="size-3 shrink-0 text-primary" />}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" aria-label={'Actions for ' + doc.title} className="grid size-8 shrink-0 place-items-center rounded text-muted-foreground hover:bg-surface"><MoreHorizontal className="size-4" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => begin({ kind: 'document-move', id: doc.id }, doc.folderId || '')}><FolderInput className="size-4" />Move to folder</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => act(() => store.toggleFavorite(doc.id))}><Star className="size-4" />{doc.favorite ? 'Remove favorite' : 'Add to favorites'}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => begin({ kind: 'document-rename', id: doc.id }, doc.title)}><PenLine className="size-4" />Rename</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => act(() => { const id = store.duplicateDocument(doc.id); if (id) onSelect(id); })}><Copy className="size-4" />Duplicate</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onHistory(doc.id)}><History className="size-4" />Version history</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => act(() => store.deleteDocument(doc.id), 'Moved to Trash. Restore it from the Trash tab.')} className="text-destructive"><Trash2 className="size-4" />Move to Trash</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>;
  }
  function branch(parentId: string | null, depth = 0): React.ReactNode {
    if (depth > folders.length) return null;
    return <ul className={cn('min-w-0 space-y-0.5', depth > 0 && 'ml-3 border-l border-border pl-1')}>
      {liveFolders.filter(folder => folder.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name)).map(folder => <li key={folder.id}>
        <div className="flex min-w-0 items-center rounded-md hover:bg-elevated">
          <button type="button" aria-expanded={!collapsed.includes(folder.id)} aria-label={(collapsed.includes(folder.id) ? 'Expand ' : 'Collapse ') + folder.name}
            onClick={() => setCollapsed(previous => previous.includes(folder.id) ? previous.filter(id => id !== folder.id) : [...previous, folder.id])}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left text-xs font-medium">
            <ChevronRight className={cn('size-3 shrink-0 transition-transform', !collapsed.includes(folder.id) && 'rotate-90')} /><Folder className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{folder.name}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" aria-label={'Folder actions for ' + folder.name} className="grid size-8 shrink-0 place-items-center rounded text-muted-foreground"><MoreHorizontal className="size-4" /></button></DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => act(() => { const id = store.createDocument(''); store.moveDocument(id, folder.id); onSelect(id); })}><FilePlus2 className="size-4" />New document here</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => begin({ kind: 'create', parentId: folder.id })}><FolderPlus className="size-4" />New subfolder</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => begin({ kind: 'rename', id: folder.id }, folder.name)}><PenLine className="size-4" />Rename folder</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => begin({ kind: 'folder-move', id: folder.id }, folder.parentId || '')}><FolderInput className="size-4" />Move folder</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => act(() => store.deleteFolder(folder.id), 'Folder and its documents moved to Trash.')} className="text-destructive"><Trash2 className="size-4" />Move folder to Trash</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {!collapsed.includes(folder.id) && branch(folder.id, depth + 1)}
      </li>)}
      {visible.filter(doc => (doc.folderId || null) === parentId).sort((a, b) => a.title.localeCompare(b.title)).map(documentRow)}
    </ul>;
  }
  const moving = operation?.kind === 'folder-move' || operation?.kind === 'document-move';
  const destinations = liveFolders.filter(folder => operation?.kind !== 'folder-move' || !folderTrail(folders, folder.id).some(part => part.id === operation.id));
  const title = operation?.kind === 'document-rename' ? 'Rename document' : operation?.kind === 'create' ? 'Create folder' : operation?.kind === 'rename' ? 'Rename folder' : 'Move to folder';
  return <section aria-label="Document library" className="flex min-h-0 flex-1 flex-col">
    <div className="flex items-center justify-between px-3 pt-3 pb-2"><h2 className="text-xs font-semibold text-muted-foreground">On this device <span className="font-normal">· {live.length}</span></h2><button type="button" aria-label="Create folder" onClick={() => begin({ kind: 'create' })} className="grid size-8 place-items-center rounded hover:bg-elevated"><FolderPlus className="size-4" /></button></div>
    <label className="relative mx-2 mb-2"><Search aria-hidden className="absolute top-2.5 left-2 size-3.5 text-muted-foreground" /><input type="search" aria-label="Search documents by title or content" placeholder="Search documents…" value={query} onChange={event => setQuery(event.target.value)} className="h-9 w-full rounded-md border border-border bg-canvas pr-2 pl-7 text-xs" /></label>
    <div role="group" aria-label="Library filters" className="mx-2 mb-2 grid grid-cols-4 rounded-md bg-elevated p-0.5">
      {(['all', 'favorites', 'recent', 'trash'] as const).map(item => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={cn('min-h-8 rounded px-1 text-[11px] capitalize', filter === item ? 'bg-surface text-foreground' : 'text-muted-foreground')}>{item === 'favorites' ? 'Starred' : item === 'trash' ? 'Trash' : item}</button>)}
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      {filter === 'trash' ? <><p className="px-2 py-2 text-xs leading-relaxed text-muted-foreground">Recover deleted documents and folders here. Restoring keeps their content and history.</p>
        {!trash.length && !trashFolders.length && <p role="status" className="px-2 py-4 text-xs text-muted-foreground">Trash is empty.</p>}
        {trashFolders.filter(folder => folder.name.toLowerCase().includes(query.toLowerCase())).map(folder => <div key={folder.id} className="flex items-center gap-2 py-1 text-xs"><Folder className="size-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{folder.name}</span><Button variant="ghost" size="sm" aria-label={'Restore folder ' + folder.name} onClick={() => act(() => store.restoreFolder(folder.id), 'Folder restored.')}><RotateCcw className="size-3" />Restore</Button></div>)}
        {trash.filter(doc => (doc.title + doc.markdown).toLowerCase().includes(query.toLowerCase())).map(doc => <div key={doc.id} className="flex items-center gap-2 py-1 text-xs"><FileText className="size-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{doc.title}</span><Button variant="ghost" size="sm" aria-label={'Restore ' + doc.title} onClick={() => act(() => store.restoreDocument(doc.id), 'Document restored.')}><RotateCcw className="size-3" />Restore</Button></div>)}
      </> : filter === 'all' && !query.trim() ? branch(null) : <ul>{[...visible].sort((a, b) => filter === 'recent' ? (b.lastOpenedAt || b.updatedAt) - (a.lastOpenedAt || a.updatedAt) : a.title.localeCompare(b.title)).slice(0, filter === 'recent' ? 20 : undefined).map(documentRow)}</ul>}
      {filter !== 'trash' && !visible.length && <p role="status" className="px-2 py-4 text-xs leading-relaxed text-muted-foreground">{query ? 'No documents match. Try another search.' : filter === 'favorites' ? 'Add favorites from a document’s menu for quick access.' : 'Create a document to start writing.'}</p>}
    </div>
    <Dialog open={Boolean(operation)} onOpenChange={open => { if (!open) setOperation(null); }}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{moving ? 'Documents keep their IDs and links when moved.' : 'Organize your local documents into nested folders.'}</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm">{moving ? 'Destination' : operation?.kind === 'document-rename' ? 'Document title' : 'Folder name'}
            {moving ? <select autoFocus aria-label="Destination folder" value={value} onChange={event => setValue(event.target.value)} className="mt-2 h-10 w-full rounded-md border border-border bg-surface px-2"><option value="">Workspace root</option>{destinations.map(folder => <option key={folder.id} value={folder.id}>{folderTrail(folders, folder.id).map(part => part.name).join(' / ')}</option>)}</select> : <input autoFocus required maxLength={operation?.kind === 'document-rename' ? 200 : 100} value={value} onChange={event => setValue(event.target.value)} className="mt-2 h-10 w-full rounded-md border border-border bg-surface px-3" />}
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOperation(null)}>Cancel</Button><Button type="submit">{moving ? 'Move' : 'Save'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
