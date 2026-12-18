import type { StudioDocument } from './documents';

export interface SharedDocument extends StudioDocument {
  id: string;
  revision: number;
  updatedAt: string;
  allowEdits: boolean;
  permission: 'view' | 'edit' | 'owner';
}

export interface ManagedShare {
  id: string;
  ownerToken: string;
  editToken: string;
}

export class SharedRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export function isManagedShare(value: unknown): value is ManagedShare {
  return Boolean(value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && /^[\w-]{22}$/.test(value.id)
    && 'ownerToken' in value && typeof value.ownerToken === 'string' && /^[\w-]{32}$/.test(value.ownerToken)
    && 'editToken' in value && typeof value.editToken === 'string' && /^[\w-]{32}$/.test(value.editToken));
}

export function sharedUrl(id: string, href: string, kind: 'view' | 'edit' | 'owner' = 'view', token?: string): string {
  if (!/^[\w-]{22}$/.test(id)) throw new Error('This shared document link is invalid.');
  const url = new URL(`/s/${encodeURIComponent(id)}`, href);
  if (kind !== 'view') {
    if (!token || !/^[\w-]{32}$/.test(token)) throw new Error('This sharing permission is missing a valid access key.');
    url.hash = `${kind}=${token}`;
  }
  return url.href;
}

export function sharedAccess(href: string): { id: string; token?: string } | null {
  const url = new URL(href);
  const path = url.pathname.match(/^\/s\/([\w-]{22})\/?$/);
  if (!path) return null;
  const fragment = new URLSearchParams(url.hash.slice(1));
  return { id: path[1], token: fragment.get('owner') || fragment.get('edit') || undefined };
}

function isSharedDocument(value: unknown): value is SharedDocument {
  if (!value || typeof value !== 'object') return false;
  return 'id' in value && typeof value.id === 'string' && /^[\w-]{22}$/.test(value.id)
    && 'title' in value && typeof value.title === 'string' && Boolean(value.title.trim()) && value.title.length <= 200
    && 'markdown' in value && typeof value.markdown === 'string' && Boolean(value.markdown.trim()) && value.markdown.length <= 100000
    && 'html' in value && value.html === ''
    && 'revision' in value && Number.isSafeInteger(value.revision) && Number(value.revision) > 0
    && 'updatedAt' in value && typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))
    && 'allowEdits' in value && typeof value.allowEdits === 'boolean'
    && 'permission' in value && ['view', 'edit', 'owner'].includes(String(value.permission));
}

async function request(path: string, method: string, token?: string, body?: unknown, signal?: AbortSignal, fetcher: typeof fetch = fetch) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => controller.abort(new DOMException(method === 'GET'
    ? 'The shared document took too long to load. Please try again.'
    : 'The sharing request timed out and may have reached the server. Keep your edits and load the latest saved version before retrying. A newly created copy may exist even if its link was not returned.', 'TimeoutError')), 20000);
  try {
    const response = await fetcher(`/api/shares${path}`, {
      method, cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-MailMark-Request': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let result: unknown;
    try { result = await response.json(); }
    catch {
      if (controller.signal.aborted) throw controller.signal.reason;
      throw new SharedRequestError(`The sharing service returned an unreadable response (${response.status}). Keep your edits and load the latest saved version before retrying any change.`, response.status);
    }
    if (!response.ok) throw new SharedRequestError(result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error : `Sharing could not be completed (${response.status}). Keep your edits and load the latest saved version before retrying any change.`, response.status);
    if (!result || typeof result !== 'object') throw new Error('The sharing service returned an invalid response.');
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw controller.signal.reason;
    if (error instanceof TypeError) throw new Error('The sharing service could not be reached. Keep your edits and load the latest saved version before retrying any change.');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}

function documentResult(result: object, id?: string): SharedDocument {
  if (!('document' in result) || !isSharedDocument(result.document) || (id && result.document.id !== id)) throw new Error('The sharing service returned an invalid document.');
  return result.document;
}

export async function fetchSharedDocument(id: string, token?: string, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<SharedDocument> {
  return documentResult(await request(`/${encodeURIComponent(id)}`, 'GET', token, undefined, signal, fetcher), id);
}

export async function createSharedDocument(doc: StudioDocument, allowEdits: boolean): Promise<{ document: SharedDocument; share: ManagedShare }> {
  const result = await request('', 'POST', undefined, { title: doc.title, markdown: doc.markdown, allowEdits });
  const document = documentResult(result);
  const share = { id: document.id, ownerToken: 'ownerToken' in result ? result.ownerToken : undefined, editToken: 'editToken' in result ? result.editToken : undefined };
  if (!isManagedShare(share)) throw new Error('The sharing service did not return the management keys.');
  return { document, share };
}

export async function saveSharedDocument(doc: SharedDocument, token: string, title: string, markdown: string): Promise<SharedDocument> {
  return documentResult(await request(`/${encodeURIComponent(doc.id)}`, 'PUT', token, { title, markdown, revision: doc.revision }), doc.id);
}

export async function configureSharedDocument(doc: SharedDocument, ownerToken: string, allowEdits: boolean, rotateEditor = false) {
  const result = await request(`/${encodeURIComponent(doc.id)}`, 'PATCH', ownerToken, { allowEdits, rotateEditor, revision: doc.revision });
  const editToken = 'editToken' in result && typeof result.editToken === 'string' ? result.editToken : undefined;
  if (rotateEditor && (!editToken || !/^[\w-]{32}$/.test(editToken))) throw new Error('The sharing service did not return the new edit key.');
  return { document: documentResult(result, doc.id), editToken };
}

export async function revokeSharedDocument(id: string, ownerToken: string): Promise<void> {
  await request(`/${encodeURIComponent(id)}`, 'DELETE', ownerToken);
}
