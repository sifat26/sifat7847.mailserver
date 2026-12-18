'use client';

import { create } from 'zustand';
import { DEFAULT_MARKDOWN, titleFromMarkdown } from '@/lib/documents';
import { isManagedShare, type ManagedShare } from '@/lib/shared-documents';

export type View = 'markdown' | 'reader' | 'email' | 'files';
export type Theme = 'light' | 'dark';
export type Layout = 'source' | 'split' | 'preview';
export type ReaderFont = 'sans' | 'serif';
export type ReaderWidth = 'comfortable' | 'wide' | 'full';

export interface Draft {
  id: string;
  title: string;
  markdown: string;
  updatedAt: number;
  folderId?: string;
  favorite?: boolean;
  lastOpenedAt?: number;
  deletedAt?: number;
  trashRootId?: string;
  versions?: DraftVersion[];
  share?: ManagedShare;
}

export interface WorkspaceFolder {
  id: string;
  name: string;
  parentId: string | null;
  deletedAt?: number;
  trashRootId?: string;
}

export function folderTrail(folders: WorkspaceFolder[], id?: string | null): WorkspaceFolder[] {
  const trail: WorkspaceFolder[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const folder = folders.find(item => item.id === id);
    if (!folder) break;
    trail.unshift(folder);
    id = folder.parentId;
  }
  return trail;
}

export interface DraftVersion {
  id: string;
  title: string;
  markdown: string;
  savedAt: number;
  reason: 'automatic' | 'manual' | 'before-restore';
}

const HISTORY_LIMIT = 20;
const HISTORY_CHARACTERS = 500000;

function trimVersions(versions: DraftVersion[]): DraftVersion[] {
  let characters = 0;
  return versions.slice(0, HISTORY_LIMIT).filter(version => {
    characters += version.markdown.length;
    return characters <= HISTORY_CHARACTERS;
  });
}

function checkpoint(draft: Draft, reason: DraftVersion['reason']): Draft {
  const versions = draft.versions || [];
  if (versions[0]?.markdown === draft.markdown && versions[0]?.title === draft.title) return draft;
  return { ...draft, versions: trimVersions([
    { id: uid(), title: draft.title, markdown: draft.markdown, savedAt: Date.now(), reason }, ...versions,
  ]) };
}

const LIBRARY_KEY = 'md_studio_library';
const LEGACY_KEY = 'md_studio_draft';
const THEME_KEY = 'app_theme';
const PREFS_KEY = 'md_studio_prefs';

const uid = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (error) {
    console.warn(`Local data could not be read (${key}):`, error);
    return null;
  }
}

function writeJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`Local data could not be saved (${key}):`, error);
    return false;
  }
}

function newDraft(markdown = '', title?: string): Draft {
  return { id: uid(), lastOpenedAt: Date.now(), title: title?.trim() || titleFromMarkdown(markdown), markdown, updatedAt: Date.now() };
}

interface StudioStore {
  ready: boolean;
  saved: boolean;
  saveStatus: 'saving' | 'saved' | 'error';
  storageError: string;
  folders: WorkspaceFolder[];
  documents: Draft[];
  activeId: string;
  theme: Theme;
  view: View;
  layout: Layout;
  zen: boolean;
  syncScroll: boolean;
  readerFont: ReaderFont;
  readerWidth: ReaderWidth;
  readerSize: number;

  hydrate: () => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setView: (view: View) => void;
  setLayout: (layout: Layout) => void;
  setZen: (zen: boolean) => void;
  toggleZen: () => void;
  setSyncScroll: (sync: boolean) => void;
  setReaderFont: (font: ReaderFont) => void;
  setReaderWidth: (width: ReaderWidth) => void;
  setReaderSize: (size: number) => void;

  updateMarkdown: (markdown: string) => void;
  renameDocument: (id: string, title: string) => void;
  createDocument: (markdown?: string, title?: string) => string;
  selectDocument: (id: string) => void;
  duplicateDocument: (id: string) => string | null;
  deleteDocument: (id: string) => void;
  saveVersion: (id: string) => void;
  restoreVersion: (id: string, versionId: string) => void;
  retrySave: () => boolean;
  importBackup: (value: unknown) => number;
  createFolder: (name: string, parentId?: string | null) => string;
  renameFolder: (id: string, name: string) => void;
  moveFolder: (id: string, parentId: string | null) => void;
  deleteFolder: (id: string) => void;
  restoreFolder: (id: string) => void;
  moveDocument: (id: string, folderId: string | null) => void;
  restoreDocument: (id: string) => void;
  toggleFavorite: (id: string) => void;
  markSaved: (saved: boolean) => void;
  setDocumentShare: (id: string, share?: ManagedShare) => void;
}

export const useStudioStore = create<StudioStore>((set, get) => {
  let librarySnapshot: string | null = null;
  let readBlocked = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  function persist(): boolean {
    clearTimeout(saveTimer);
    set({ saveStatus: 'saving' });
    const { documents, folders, activeId, theme, layout, syncScroll, readerFont, readerWidth, readerSize } = get();
    try {
      if (readBlocked) throw new Error('The saved library could not be read safely. Download a workspace backup, then repair browser storage or reload after restoring it. The original data has not been overwritten.');
      if (localStorage.getItem(LIBRARY_KEY) !== librarySnapshot) throw new Error('This library changed in another tab. Download your workspace backup before reloading to load those changes.');
      const serialized = JSON.stringify({ version: 2, documents, folders, activeId });
      localStorage.setItem(LIBRARY_KEY, serialized);
      librarySnapshot = serialized;
      localStorage.setItem(LEGACY_KEY, documents.find(item => item.id === activeId && !item.deletedAt)?.markdown ?? '');
      set({ saved: true, saveStatus: 'saved', storageError: '' });
    } catch (error) {
      console.warn('Local library could not be saved:', error);
      set({ saved: false, saveStatus: 'error', storageError: error instanceof Error ? error.message : 'Browser storage failed. Download a workspace backup to keep your work.' });
      return false;
    }
    writeJSON(PREFS_KEY, { layout, syncScroll, readerFont, readerWidth, readerSize });
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* document saving is independent of theme storage */ }
    return true;
  }

  function validFolder(id?: string | null) {
    if (id && !get().folders.some(folder => folder.id === id && !folder.deletedAt)) throw new Error('Choose an existing folder outside Trash.');
  }
  function folderName(name: string) {
    const result = name.trim();
    if (!result || result.length > 100 || /[/\\\r\n]/.test(result) || result === '.' || result === '..') throw new Error('Use a folder name of 1–100 characters without slashes or line breaks.');
    return result;
  }
  function uniqueFolder(name: string, parentId: string | null, except?: string) {
    if (get().folders.some(item => !item.deletedAt && item.id !== except && item.parentId === parentId && item.name.toLowerCase() === name.toLowerCase())) throw new Error('A folder with that name already exists here.');
  }

  function patchActive(markdown: string) {
    const { documents, activeId } = get();
    const index = documents.findIndex((item) => item.id === activeId && !item.deletedAt);
    if (index < 0) return;
    const previous = documents[index];
    if (previous.markdown === markdown) return;
    const lastVersion = previous.versions?.[0];
    const current = !lastVersion || Date.now() - lastVersion.savedAt >= 60000 || !markdown.trim()
      ? checkpoint(previous, 'automatic') : previous;
    const autoTitle = current.title === titleFromMarkdown(current.markdown);
    const next: Draft = {
      ...current,
      markdown,
      title: autoTitle ? titleFromMarkdown(markdown) : current.title,
      updatedAt: Date.now(),
    };
    const copy = documents.slice();
    copy[index] = next;
    set({ documents: copy });
    if (typeof window === 'undefined') persist();
    else {
      set({ saved: false, saveStatus: 'saving' });
      clearTimeout(saveTimer);
      saveTimer = setTimeout(persist, 300);
    }
  }

  return {
    ready: false,
    saved: true,
    saveStatus: 'saved',
    storageError: '',
    folders: [],
    documents: [],
    activeId: '',
    theme: 'dark',
    view: 'markdown',
    layout: 'split',
    zen: false,
    syncScroll: true,
    readerFont: 'sans',
    readerWidth: 'comfortable',
    readerSize: 17,

    hydrate: () => {
      if (get().ready) return;

      let documents: Draft[] = [];
      let activeId = '';
      let stored: { version?: number; documents?: Draft[]; folders?: WorkspaceFolder[]; activeId?: string } | null = null;
      try {
        librarySnapshot = localStorage.getItem(LIBRARY_KEY);
        stored = librarySnapshot === null ? null : JSON.parse(librarySnapshot);
        if (librarySnapshot !== null && (!stored || (stored.version !== undefined && stored.version !== 2) || !Array.isArray(stored.documents) || stored.documents.some(item =>
          !item || typeof item.markdown !== 'string' || typeof item.id !== 'string') || new Set(stored.documents.map(item => item.id)).size !== stored.documents.length)) throw new Error('Invalid library');
      } catch { readBlocked = true; }
      const folders: WorkspaceFolder[] = [];
      for (const item of Array.isArray(stored?.folders) ? stored.folders : []) {
        if (item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim() && !folders.some(folder => folder.id === item.id)) folders.push({
          id: item.id, name: item.name, parentId: typeof item.parentId === 'string' ? item.parentId : null,
          ...(Number.isFinite(item.deletedAt) && item.deletedAt! > 0 ? { deletedAt: item.deletedAt, trashRootId: item.trashRootId } : {}),
        });
      }
      // Repair orphan/cyclic organization without discarding document contents or IDs.
      for (const folder of folders) if (folder.parentId && (!folders.some(item => item.id === folder.parentId) || folderTrail(folders, folder.parentId).some(item => item.id === folder.id))) folder.parentId = null;
      if (stored && Array.isArray(stored.documents)) {
        documents = stored.documents
          .filter((item): item is Draft => Boolean(item) && typeof item.markdown === 'string' && typeof item.id === 'string')
          .map((item) => ({
            id: item.id,
            title: typeof item.title === 'string' && item.title.trim() ? item.title : titleFromMarkdown(item.markdown),
            markdown: item.markdown,
            folderId: folders.some(folder => folder.id === item.folderId) ? item.folderId : undefined,
            favorite: item.favorite === true,
            lastOpenedAt: Number.isFinite(item.lastOpenedAt) ? item.lastOpenedAt : item.updatedAt,
            ...(Number.isFinite(item.deletedAt) && item.deletedAt! > 0 ? { deletedAt: item.deletedAt, trashRootId: item.trashRootId } : {}),
            updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(),
            ...(isManagedShare(item.share) ? { share: item.share } : {}),
            versions: trimVersions(Array.isArray(item.versions) ? item.versions.filter(version =>
              version && typeof version.id === 'string' && typeof version.title === 'string' &&
              typeof version.markdown === 'string' && Number.isFinite(version.savedAt) &&
              ['automatic', 'manual', 'before-restore'].includes(version.reason)) : []),
          }));
        if (documents.length) {
          activeId = documents.some((item) => item.id === stored.activeId && !item.deletedAt) ? String(stored.activeId) : documents.find(item => !item.deletedAt)?.id || '';
        }
      }

      if (!documents.some(item => !item.deletedAt)) {
        let legacy = DEFAULT_MARKDOWN;
        try {
          const raw = localStorage.getItem(LEGACY_KEY);
          if (raw !== null) legacy = raw;
        } catch {
          /* first run without storage */
        }
        const draft = newDraft(legacy);
        documents = [...documents, draft];
        activeId = draft.id;
      }

      let theme: Theme = 'dark';
      try {
        const preference = localStorage.getItem(THEME_KEY);
        if (preference === 'light' || preference === 'dark') theme = preference;
      } catch {
        /* keep the default */
      }

      const prefs = readJSON<{ layout?: Layout; syncScroll?: boolean; readerFont?: ReaderFont; readerWidth?: ReaderWidth; readerSize?: number }>(PREFS_KEY) || {};

      set({
        ready: true,
        folders,
        documents,
        activeId,
        theme,
        layout: prefs.layout === 'source' || prefs.layout === 'preview' || prefs.layout === 'split' ? prefs.layout : 'split',
        syncScroll: prefs.syncScroll !== false,
        readerFont: prefs.readerFont === 'serif' ? 'serif' : 'sans',
        readerWidth: prefs.readerWidth === 'wide' || prefs.readerWidth === 'full' ? prefs.readerWidth : 'comfortable',
        readerSize: typeof prefs.readerSize === 'number' ? Math.min(24, Math.max(13, prefs.readerSize)) : 17,
      });
      // Reading a library must not act as a competing tab write. Additive migration
      // is persisted on the next edit or explicit save.
      if (librarySnapshot === null || readBlocked) persist();
    },

    setTheme: (theme) => {
      set({ theme });
      persist();
    },
    toggleTheme: () => {
      set({ theme: get().theme === 'dark' ? 'light' : 'dark' });
      persist();
    },
    setView: (view) => set({ view }),
    setLayout: (layout) => {
      set({ layout });
      persist();
    },
    setZen: (zen) => set({ zen }),
    toggleZen: () => set({ zen: !get().zen }),
    setSyncScroll: (syncScroll) => {
      set({ syncScroll });
      persist();
    },
    setReaderFont: (readerFont) => {
      set({ readerFont });
      persist();
    },
    setReaderWidth: (readerWidth) => {
      set({ readerWidth });
      persist();
    },
    setReaderSize: (readerSize) => {
      set({ readerSize: Math.min(24, Math.max(13, readerSize)) });
      persist();
    },

    updateMarkdown: (markdown) => patchActive(markdown),

    renameDocument: (id, title) => {
      const documents = get().documents.map((item) => (item.id === id && item.title !== (title.trim() || 'Untitled document')
        ? { ...checkpoint(item, 'automatic'), title: title.trim() || 'Untitled document', updatedAt: Date.now() } : item));
      set({ documents });
      persist();
    },

    createDocument: (markdown = '', title) => {
      const draft = newDraft(markdown, title);
      set({ documents: [draft, ...get().documents], activeId: draft.id, view: 'markdown' });
      persist();
      return draft.id;
    },

    selectDocument: (id) => {
      const target = get().documents.find((item) => item.id === id);
      if (!target || target.deletedAt) return;
      const currentId = get().activeId;
      set({ documents: get().documents.map(doc => doc.id === currentId && currentId !== id ? checkpoint(doc, 'automatic') : doc.id === id ? { ...doc, lastOpenedAt: Date.now() } : doc), activeId: id, view: 'markdown' });
      persist();
    },

    duplicateDocument: (id) => {
      const source = get().documents.find((item) => item.id === id);
      if (!source || source.deletedAt) return null;
      const copy: Draft = { folderId: source.folderId, lastOpenedAt: Date.now(), markdown: source.markdown, versions: [], id: uid(), title: `${source.title} copy`, updatedAt: Date.now() };
      set({ documents: [copy, ...get().documents], activeId: copy.id, view: 'markdown' });
      persist();
      return copy.id;
    },

    deleteDocument: (id) => {
      const { documents, activeId } = get();
      if (!documents.some(item => item.id === id && !item.deletedAt)) return;
      const next = documents.map(item => item.id === id ? { ...item, deletedAt: Date.now() } : item);
      let target = next.find(item => !item.deletedAt);
      if (!target) { target = newDraft(''); next.unshift(target); }
      set({ documents: next, activeId: activeId === id ? target.id : activeId });
      persist();
    },
    restoreDocument: (id) => {
      set({ documents: get().documents.map(item => item.id === id ? { ...item, deletedAt: undefined, trashRootId: undefined,
        folderId: get().folders.some(folder => folder.id === item.folderId && !folder.deletedAt) ? item.folderId : undefined } : item) });
      persist();
    },
    toggleFavorite: id => { set({ documents: get().documents.map(item => item.id === id ? { ...item, favorite: !item.favorite } : item) }); persist(); },
    moveDocument: (id, folderId) => {
      validFolder(folderId);
      set({ documents: get().documents.map(item => item.id === id && !item.deletedAt ? { ...item, folderId: folderId || undefined } : item) }); persist();
    },
    createFolder: (value, parentId = null) => {
      validFolder(parentId); const name = folderName(value); uniqueFolder(name, parentId);
      const folder = { id: uid(), name, parentId };
      set({ folders: [...get().folders, folder] }); persist(); return folder.id;
    },
    renameFolder: (id, value) => {
      const folder = get().folders.find(item => item.id === id && !item.deletedAt);
      if (!folder) throw new Error('Folder is unavailable.');
      const name = folderName(value); uniqueFolder(name, folder.parentId, id);
      set({ folders: get().folders.map(item => item.id === id ? { ...item, name } : item) }); persist();
    },
    moveFolder: (id, parentId) => {
      validFolder(parentId);
      const folder = get().folders.find(item => item.id === id && !item.deletedAt);
      if (!folder) throw new Error('Folder is unavailable.');
      if (folderTrail(get().folders, parentId).some(item => item.id === id)) throw new Error('A folder cannot be moved into itself or its descendants.');
      uniqueFolder(folder.name, parentId, id);
      set({ folders: get().folders.map(item => item.id === id ? { ...item, parentId } : item) }); persist();
    },
    deleteFolder: id => {
      const folders = get().folders;
      const ids = new Set(folders.filter(item => !item.deletedAt && folderTrail(folders, item.id).some(part => part.id === id)).map(item => item.id));
      if (!ids.size) return;
      const deletedAt = Date.now();
      const documents = get().documents.map(item => !item.deletedAt && item.folderId && ids.has(item.folderId) ? { ...item, deletedAt, trashRootId: id } : item);
      let next = documents.find(item => !item.deletedAt);
      if (!next) { next = newDraft(''); documents.unshift(next); }
      set({ folders: folders.map(item => ids.has(item.id) ? { ...item, deletedAt, trashRootId: id } : item), documents,
        activeId: documents.some(item => item.id === get().activeId && !item.deletedAt) ? get().activeId : next.id }); persist();
    },
    restoreFolder: id => {
      const original = get().folders.find(item => item.id === id && item.deletedAt);
      if (!original) return;
      const rootId = original.trashRootId || id;
      const restoring = get().folders.filter(item => item.trashRootId === rootId || item.id === rootId);
      const rootFolder = restoring.find(item => item.id === rootId);
      const parentId = get().folders.some(item => item.id === rootFolder?.parentId && !item.deletedAt) ? rootFolder!.parentId : null;
      if (rootFolder) uniqueFolder(rootFolder.name, parentId, rootId);
      set({ folders: get().folders.map(item => restoring.some(folder => folder.id === item.id) ? { ...item, deletedAt: undefined, trashRootId: undefined, parentId: item.id === rootId ? parentId : item.parentId } : item),
        documents: get().documents.map(item => item.trashRootId === rootId ? { ...item, deletedAt: undefined, trashRootId: undefined } : item) }); persist();
    },
    retrySave: persist,
    importBackup: value => {
      if (!value || typeof value !== 'object' || !('documents' in value) || !Array.isArray(value.documents) || !('folders' in value) || !Array.isArray(value.folders)) throw new Error('Choose a MailMark workspace JSON backup.');
      const incoming = value as { documents: Draft[]; folders: WorkspaceFolder[] };
      if (incoming.documents.some(doc => !doc || typeof doc.id !== 'string' || typeof doc.title !== 'string' || typeof doc.markdown !== 'string' || !Number.isFinite(doc.updatedAt)) ||
          incoming.folders.some(folder => !folder || typeof folder.id !== 'string' || typeof folder.name !== 'string' || (folder.parentId !== null && typeof folder.parentId !== 'string')) ||
          new Set(incoming.documents.map(doc => doc.id)).size !== incoming.documents.length || new Set(incoming.folders.map(folder => folder.id)).size !== incoming.folders.length) throw new Error('The workspace backup is invalid. Current documents are unchanged.');
      const existing = new Set([...get().documents.map(doc => doc.id), ...get().folders.map(folder => folder.id)]);
      const remap = new Map([...incoming.documents, ...incoming.folders].map(item => [item.id, existing.has(item.id) ? uid() : item.id]));
      const folders = incoming.folders.map(folder => ({ id: remap.get(folder.id)!, name: existing.has(folder.id) ? folderName(folder.name).slice(0, 88) + ' (recovered)' : folderName(folder.name), parentId: folder.parentId ? remap.get(folder.parentId) || folder.parentId : null, deletedAt: Number.isFinite(folder.deletedAt) && folder.deletedAt! > 0 ? folder.deletedAt : undefined, trashRootId: typeof folder.trashRootId === 'string' ? remap.get(folder.trashRootId) || folder.trashRootId : undefined }));
      if (folders.some(folder => folder.parentId && (!folders.some(item => item.id === folder.parentId) || folderTrail(folders, folder.parentId).some(item => item.id === folder.id)))) throw new Error('The backup contains invalid folder relationships.');
      const rewrite = (text: string) => text.replace(/(\]\(\/?\?doc=)([a-zA-Z0-9-]+)(\))/g, (whole, before, id, after) => remap.has(id) ? before + remap.get(id) + after : whole);
      const docs = incoming.documents.map(doc => ({ ...doc, id: remap.get(doc.id)!, markdown: rewrite(doc.markdown),
        title: existing.has(doc.id) ? doc.title + ' (recovered)' : doc.title,
        folderId: doc.folderId ? remap.get(doc.folderId) || doc.folderId : undefined,
        deletedAt: Number.isFinite(doc.deletedAt) && doc.deletedAt! > 0 ? doc.deletedAt : undefined,
        trashRootId: typeof doc.trashRootId === 'string' ? remap.get(doc.trashRootId) || doc.trashRootId : undefined,
        versions: trimVersions(Array.isArray(doc.versions) ? doc.versions.filter(version => version && typeof version.id === 'string' && typeof version.title === 'string' && typeof version.markdown === 'string' && Number.isFinite(version.savedAt)).map(version => ({ ...version, markdown: rewrite(version.markdown) })) : []), share: isManagedShare(doc.share) ? doc.share : undefined }));
      if (docs.some(doc => doc.folderId && !folders.some(folder => folder.id === doc.folderId))) throw new Error('The backup references missing folders.');
      set({ folders: [...get().folders, ...folders], documents: [...get().documents, ...docs], activeId: docs.find(doc => !doc.deletedAt)?.id || get().activeId });
      persist(); return docs.length;
    },

    saveVersion: (id) => {
      set({ documents: get().documents.map(doc => doc.id === id ? checkpoint(doc, 'manual') : doc) });
      persist();
    },

    restoreVersion: (id, versionId) => {
      const doc = get().documents.find(item => item.id === id);
      const version = doc?.versions?.find(item => item.id === versionId);
      if (!doc || !version) throw new Error('This version is no longer available. Reopen version history.');
      const restored = { ...checkpoint(doc, 'before-restore'), markdown: version.markdown, title: version.title, updatedAt: Date.now() };
      set({ documents: get().documents.map(item => item.id === id ? restored : item), activeId: id, view: 'markdown' });
      persist();
    },

    markSaved: (saved) => set({ saved }),
    setDocumentShare: (id, share) => {
      if (share && !isManagedShare(share)) throw new Error('The sharing management keys are invalid.');
      set({ documents: get().documents.map(doc => doc.id === id ? { ...doc, share } : doc) });
      persist();
    },
  };
});

export function useActiveDraft(): Draft | undefined {
  return useStudioStore((state) => state.documents.find((item) => item.id === state.activeId));
}
