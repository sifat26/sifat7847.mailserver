import type { NextApiRequest, NextApiResponse } from 'next';
import { accessToken, configureShare, content, createShare, limitShareWrites, readShare, revision, revokeShare, saveShare, shareId, ShareError } from '@/lib/share-storage';

export const config = { api: { bodyParser: { sizeLimit: '700kb' } } };

function sameOrigin(req: NextApiRequest) {
  const origin = req.headers.origin;
  let valid = false;
  try { valid = typeof origin === 'string' && new URL(origin).host === req.headers.host && /^https?:/.test(origin); }
  catch { /* rejected below */ }
  if (!valid || req.headers['x-mailmark-request'] !== '1') throw new ShareError('Open this site directly and try the sharing action again.', 403, 'origin');
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const path = req.query.share;
  const parts = Array.isArray(path) ? path : path ? [path] : [];
  const allowed = parts.length === 0 ? ['POST'] : ['GET', 'PUT', 'PATCH', 'DELETE'];
  if (parts.length > 1) { res.status(404).json({ error: 'Sharing endpoint not found.' }); return; }
  if (!allowed.includes(req.method || '')) { res.setHeader('Allow', allowed.join(', ')); res.status(405).json({ error: 'Method not allowed.' }); return; }
  try {
    if (req.method !== 'GET') sameOrigin(req);
    const token = accessToken(req.headers.authorization);
    const id = parts.length ? shareId(parts[0]) : undefined;
    if (id && req.method === 'GET') { res.status(200).json({ document: await readShare(id, token) }); return; }
    if (id && !token) throw new ShareError('This is a view-only link. Ask the owner for edit access.', 403, 'access');
    const body: unknown = req.body;
    if (req.method !== 'DELETE' && (!body || typeof body !== 'object' || Array.isArray(body))) throw new ShareError('The sharing request is invalid.', 400, 'request');
    const fields = body && typeof body === 'object' ? body : {};
    const doc = req.method === 'POST' || req.method === 'PUT' ? content(fields) : undefined;
    const expected = req.method === 'PUT' || req.method === 'PATCH' ? revision('revision' in fields ? fields.revision : undefined) : undefined;
    const allowEdits = 'allowEdits' in fields ? fields.allowEdits : undefined;
    if ((req.method === 'POST' || req.method === 'PATCH') && typeof allowEdits !== 'boolean') throw new ShareError('Choose whether editing is enabled.', 400, 'request');
    if (req.method === 'PATCH' && 'rotateEditor' in fields && typeof fields.rotateEditor !== 'boolean') throw new ShareError('The edit-link setting is invalid.', 400, 'request');
    if (id) {
      const existing = await readShare(id, token);
      if (existing.permission === 'view' || ((req.method === 'PATCH' || req.method === 'DELETE') && existing.permission !== 'owner')) throw new ShareError('This link does not allow that change.', 403, 'access');
    }
    const forwarded = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] : undefined;
    const client = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress) || 'unknown';
    await limitShareWrites(client, req.method === 'POST' ? 'create' : 'save');
    if (!id && doc && typeof allowEdits === 'boolean') res.status(201).json(await createShare(doc, allowEdits));
    else if (id && token && req.method === 'PUT' && doc && expected) res.status(200).json({ document: await saveShare(id, token, expected, doc) });
    else if (id && token && req.method === 'PATCH' && expected && typeof allowEdits === 'boolean') res.status(200).json(await configureShare(id, token, expected, allowEdits, 'rotateEditor' in fields && fields.rotateEditor === true));
    else if (id && token && req.method === 'DELETE') { await revokeShare(id, token); res.status(200).json({ ok: true }); }
    else throw new ShareError('The sharing request is invalid.', 400, 'request');
  } catch (error) {
    const databaseCode = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
    if (!(error instanceof ShareError)) console.error('Shared document storage failed.', databaseCode || 'connection_or_data_error');
    if (error instanceof ShareError && error.status === 429) res.setHeader('Retry-After', '3600');
    res.status(error instanceof ShareError ? error.status : 503).json({
      code: error instanceof ShareError ? error.code : databaseCode === '42P01' ? 'schema_missing' : 'storage_unavailable',
      error: error instanceof ShareError ? error.message : 'Shared document storage is temporarily unavailable. Keep your edits and load the latest saved version before retrying any change.',
    });
  }
}
