import { createHash, createHmac, randomBytes } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import type { SharedDocument } from './shared-documents';

export class ShareError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}

function database() {
  if (!process.env.DATABASE_URL) throw new ShareError('Short-link sharing is not available yet. Please use an offline snapshot or try again later.', 503, 'not_configured');
  return neon(process.env.DATABASE_URL, { fetchOptions: { cache: 'no-store' } });
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export function shareId(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w-]{22}$/.test(value)) throw new ShareError('This shared document could not be found.', 404, 'not_found');
  return value;
}

export function accessToken(header: unknown): string | undefined {
  if (header === undefined) return undefined;
  if (typeof header !== 'string' || !/^Bearer [\w-]{32}$/.test(header)) throw new ShareError('This access link is invalid. Ask the owner for a new link.', 403, 'access');
  return header.slice(7);
}

export function content(value: unknown): { title: string; markdown: string } {
  if (!value || typeof value !== 'object' || !('title' in value) || typeof value.title !== 'string'
    || !value.title.trim() || value.title.trim().length > 200 || value.title.includes('\0')
    || !('markdown' in value) || typeof value.markdown !== 'string' || !value.markdown.trim() || value.markdown.length > 100000 || value.markdown.includes('\0')) {
    throw new ShareError('Use a title of 1-200 characters and a nonempty document of up to 100,000 characters.', 400, 'content');
  }
  return { title: value.title.trim(), markdown: value.markdown };
}

export function revision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value >= 2147483647) throw new ShareError('Reload the shared document before saving.', 400, 'revision');
  return value;
}

function serialize(row: Record<string, unknown>, permission: SharedDocument['permission']): SharedDocument {
  if (typeof row.id !== 'string' || typeof row.title !== 'string' || typeof row.markdown !== 'string'
    || typeof row.allow_edits !== 'boolean' || typeof row.revision !== 'number'
    || !(typeof row.updated_at === 'string' || row.updated_at instanceof Date)) throw new Error('Invalid shared document record.');
  return { id: row.id, title: row.title, markdown: row.markdown, html: '', allowEdits: row.allow_edits, revision: row.revision,
    updatedAt: new Date(row.updated_at).toISOString(), permission };
}

function permission(row: Record<string, unknown>, token?: string): SharedDocument['permission'] {
  if (!token) return 'view';
  if (hash(token) === row.owner_hash) return 'owner';
  if (row.allow_edits && hash(token) === row.editor_hash) return 'edit';
  throw new ShareError('Editing access is no longer available with this link. Ask the owner for a new link, or open the view-only link.', 403, 'access');
}

export async function limitShareWrites(client: string, action: 'create' | 'save') {
  const sql = database();
  const key = createHmac('sha256', process.env.DATABASE_URL!).update(`${action}:${client}`).digest('hex');
  const limit = action === 'create' ? 20 : 120;
  await sql`DELETE FROM mailmark_share_limits WHERE resets_at <= now()`;
  const rows = await sql`
    INSERT INTO mailmark_share_limits AS limits (key, requests, resets_at)
    VALUES (${key}, 1, now() + interval '1 hour')
    ON CONFLICT (key) DO UPDATE SET
      requests = CASE WHEN limits.resets_at <= now() THEN 1 ELSE limits.requests + 1 END,
      resets_at = CASE WHEN limits.resets_at <= now() THEN now() + interval '1 hour' ELSE limits.resets_at END
    WHERE limits.resets_at <= now() OR limits.requests < ${limit}
    RETURNING key`;
  if (!rows.length) throw new ShareError('Too many sharing changes. Please wait up to an hour and try again.', 429, 'rate_limit');
}

export async function createShare(doc: { title: string; markdown: string }, allowEdits: boolean) {
  const sql = database();
  const id = randomBytes(16).toString('base64url');
  const ownerToken = randomBytes(24).toString('base64url');
  const editToken = randomBytes(24).toString('base64url');
  const rows = await sql`INSERT INTO mailmark_shares (id, owner_hash, editor_hash, title, markdown, allow_edits)
    VALUES (${id}, ${hash(ownerToken)}, ${hash(editToken)}, ${doc.title}, ${doc.markdown}, ${allowEdits}) RETURNING *`;
  return { document: serialize(rows[0], 'owner'), ownerToken, editToken };
}

export async function readShare(id: string, token?: string): Promise<SharedDocument> {
  const rows = await database()`SELECT * FROM mailmark_shares WHERE id = ${id}`;
  if (!rows.length) throw new ShareError('This shared document was deleted or could not be found. Ask the sender for a new link.', 404, 'not_found');
  return serialize(rows[0], permission(rows[0], token));
}

async function failedWrite(id: string, token: string, ownerOnly = false): Promise<never> {
  const doc = await readShare(id, token);
  if (doc.permission === 'view' || (ownerOnly && doc.permission !== 'owner')) throw new ShareError('Only the owner can change sharing settings.', 403, 'access');
  throw new ShareError('Someone saved a newer version or changed access. Your edits are still here. Copy or download them, then load the latest version before saving again.', 409, 'conflict');
}

export async function saveShare(id: string, token: string, expected: number, doc: { title: string; markdown: string }): Promise<SharedDocument> {
  const tokenHash = hash(token);
  const rows = await database()`UPDATE mailmark_shares SET title = ${doc.title}, markdown = ${doc.markdown}, revision = revision + 1, updated_at = now()
    WHERE id = ${id} AND revision = ${expected} AND (owner_hash = ${tokenHash} OR (editor_hash = ${tokenHash} AND allow_edits)) RETURNING *`;
  if (!rows.length) return failedWrite(id, token);
  return serialize(rows[0], permission(rows[0], token));
}

export async function configureShare(id: string, token: string, expected: number, allowEdits: boolean, rotateEditor: boolean) {
  const editToken = rotateEditor ? randomBytes(24).toString('base64url') : undefined;
  const rows = await database()`UPDATE mailmark_shares SET allow_edits = ${allowEdits},
    editor_hash = COALESCE(${editToken ? hash(editToken) : null}, editor_hash), revision = revision + 1, updated_at = now()
    WHERE id = ${id} AND owner_hash = ${hash(token)} AND revision = ${expected} RETURNING *`;
  if (!rows.length) return failedWrite(id, token, true);
  return { document: serialize(rows[0], 'owner'), ...(editToken ? { editToken } : {}) };
}

export async function revokeShare(id: string, token: string) {
  const rows = await database()`DELETE FROM mailmark_shares WHERE id = ${id} AND owner_hash = ${hash(token)} RETURNING id`;
  if (!rows.length) {
    await readShare(id, token);
    throw new ShareError('Only the owner can revoke this shared document.', 403, 'access');
  }
}
