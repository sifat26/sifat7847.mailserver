import { isManagedShare, type ManagedShare } from './shared-documents';

export interface VaultNote {
  id: string;
  title: string;
  folder: string;
  markdown: string;
  share?: ManagedShare;
  deletedAt?: number;
}

export interface VaultData {
  notes: VaultNote[];
  folders: string[];
}

export const emptyVault = (): VaultData => ({ notes: [], folders: [] });

export function validVault(value: unknown): value is VaultData {
  if (!value || typeof value !== 'object' || !('notes' in value) || !('folders' in value) ||
    !Array.isArray(value.notes) || !Array.isArray(value.folders) || value.notes.length > 500 || value.folders.length > 200) return false;
  const folders = value.folders;
  if (!folders.every(folder => typeof folder === 'string' && folder.length > 0 && folder.length <= 200 &&
    folder.split('/').every(part => part.trim() === part && part.length > 0 && part !== '.' && part !== '..')) || new Set(folders).size !== folders.length) return false;
  const ids = new Set<string>();
  return value.notes.every(note => {
    if (!note || typeof note !== 'object' || typeof note.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(note.id) || ids.has(note.id) ||
      typeof note.title !== 'string' || !note.title.trim() || note.title.length > 200 || typeof note.folder !== 'string' ||
      (note.folder !== '' && !folders.includes(note.folder)) || typeof note.markdown !== 'string' || note.markdown.length > 100000) return false;
    if (note.deletedAt !== undefined && (typeof note.deletedAt !== 'number' || !Number.isFinite(note.deletedAt) || note.deletedAt <= 0)) return false;
    if (note.share !== undefined && !isManagedShare(note.share)) return false;
    ids.add(note.id);
    return true;
  });
}

export function noteLinks(markdown: string): string[] {
  const withoutCode = markdown.replace(/^\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\1\s*$/gm, '').replace(/`[^`\n]+`/g, '');
  return [...new Set([...withoutCode.matchAll(/\[\[([^\]\n|#]+)(?:#[^\]\n|]*)?(?:\|[^\]\n]*)?\]\]/g)].map(match => match[1].trim()))];
}

export function noteTags(markdown: string): string[] {
  return [...new Set([...markdown.matchAll(/(?:^|\s)#([\p{L}\p{M}\p{N}_/-]+)/gu)].map(match => match[1]))];
}

export function resolveNote(notes: VaultNote[], target: string) {
  notes = notes.filter(note => !note.deletedAt);
  if (target.startsWith('id:')) return notes.find(note => note.id === target.slice(3));
  const normalized = target.replace(/\.md$/i, '').toLowerCase();
  const byPath = notes.filter(note => `${note.folder ? note.folder + '/' : ''}${note.title}`.toLowerCase() === normalized);
  if (byPath.length === 1) return byPath[0];
  const byTitle = notes.filter(note => note.title.toLowerCase() === normalized);
  return byTitle.length === 1 ? byTitle[0] : undefined;
}


/** Keep existing wiki references connected before a title/path change. Code stays untouched. */
export function preserveVaultLinks(previous: VaultData, next: VaultData): VaultData {
  const changed = new Set(previous.notes.filter(note => {
    const latest = next.notes.find(item => item.id === note.id);
    return latest && (latest.title !== note.title || latest.folder !== note.folder);
  }).map(note => note.id));
  if (!changed.size) return next;
  return { ...next, notes: next.notes.map(note => ({ ...note, markdown: note.markdown.replace(
    /(^\s*([\x60]{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\2\s*$|[\x60][^\x60\n]+[\x60])|\[\[([^\]\n|#]+)(#[^\]\n|]*)?(\|[^\]\n]*)?\]\]/gm,
    (whole, code: string | undefined, _fence: string | undefined, target: string | undefined, heading: string | undefined, alias: string | undefined) => {
      if (code || !target) return whole;
      const resolved = resolveNote(previous.notes, target.trim());
      return resolved && changed.has(resolved.id) ? '[[' + 'id:' + resolved.id + (heading || '') + (alias || '|' + target.trim()) + ']]' : whole;
    },
  ) })) };
}

export function moveVaultFolder(data: VaultData, source: string, destination: string): VaultData {
  destination = destination.trim();
  if (!data.folders.includes(source)) throw new Error('Folder is unavailable.');
  if (destination === source) return data;
  if (destination.startsWith(source + '/')) throw new Error('A folder cannot be moved into its own descendants.');
  if (data.folders.includes(destination)) throw new Error('A folder already exists at that path.');
  const move = (path: string) => path === source || path.startsWith(source + '/') ? destination + path.slice(source.length) : path;
  const next = preserveVaultLinks(data, { ...data, folders: data.folders.map(move), notes: data.notes.map(note => ({ ...note, folder: move(note.folder) })) });
  if (!validVault(next)) throw new Error('Folder path is invalid or conflicts with an existing folder.');
  return next;
}
