import type { NextApiRequest, NextApiResponse } from 'next';
import { createHash, randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { AuthError, readSession, requireSameOrigin } from '@/lib/google-auth';

export const config = { api: { bodyParser: { sizeLimit: '3mb' }, responseLimit: '3mb' } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (!['GET', 'POST', 'DELETE'].includes(req.method || '')) { res.status(405).json({ error: 'Method not allowed.' }); return; }
    const session = await readSession(req, res);
    if (!session.user) { res.status(401).json({ error: 'Sign in to access attachments.' }); return; }
    if (req.method !== 'GET') requireSameOrigin(req);
    if (!process.env.AWS_ENDPOINT_URL_S3 || !process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) throw new Error('Storage configuration missing');
    const s3 = new S3Client({ forcePathStyle: true, endpoint: process.env.AWS_ENDPOINT_URL_S3, region: process.env.AWS_REGION });
    const Bucket = 'mailmark-vault';
    const prefix = createHash('sha256').update(session.user.id).digest('hex') + '/';
    const id = req.query.id;
    if (id !== undefined && (typeof id !== 'string' || !/^[a-f0-9-]{36}_[^/\\\x00-\x1f]{1,150}$/.test(id))) { res.status(400).json({ error: 'Invalid attachment.' }); return; }
    if (req.method === 'GET' && !id) {
      const result = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, MaxKeys: 101 }));
      res.status(200).json({ files: (result.Contents || []).map(file => ({ id: file.Key!.slice(prefix.length), size: file.Size })) }); return;
    }
    if (req.method === 'GET' && id) {
      const file = await s3.send(new GetObjectCommand({ Bucket, Key: prefix + id }));
      if (!file.Body) throw new Error('Empty attachment response');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="attachment"; filename*=UTF-8''${encodeURIComponent(id.slice(37))}`);
      res.send(Buffer.from(await file.Body.transformToByteArray())); return;
    }
    if (req.method === 'DELETE' && id) {
      await s3.send(new DeleteObjectCommand({ Bucket, Key: prefix + id })); res.status(200).json({ ok: true }); return;
    }
    if (req.method === 'POST') {
      const { name, base64 } = req.body || {};
      if (typeof name !== 'string' || !name.trim() || name.length > 150 || /[/\\\x00-\x1f]/.test(name) || typeof base64 !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) { res.status(400).json({ error: 'Invalid attachment upload.' }); return; }
      const bytes = Buffer.from(base64, 'base64');
      if (!bytes.length || bytes.length > 2000000) { res.status(413).json({ error: 'Attachments must be between 1 byte and 2 MB.' }); return; }
      const listing = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, MaxKeys: 100 }));
      if ((listing.Contents?.length || 0) >= 100) { res.status(413).json({ error: 'Remove an attachment before uploading more (100-file limit).' }); return; }
      const fileId = `${randomUUID()}_${name}`;
      await s3.send(new PutObjectCommand({ Bucket, Key: prefix + fileId, Body: bytes, ContentType: 'application/octet-stream' }));
      res.status(201).json({ id: fileId, size: bytes.length }); return;
    }
    res.status(400).json({ error: 'Select an attachment.' });
  } catch (error) {
    console.error('Vault attachment failed:', error instanceof Error ? error.name : 'storage_error');
    const missing = error instanceof Error && error.name === 'NoSuchKey';
    res.status(error instanceof AuthError ? error.status : missing ? 404 : 503).json({ error: error instanceof AuthError ? error.message : missing ? 'Attachment not found.' : 'Attachment storage is unavailable. Please retry.' });
  }
}
