import type { NextApiRequest, NextApiResponse } from 'next';
import { neon } from '@neondatabase/serverless';
import { AuthError, readSession, requireSameOrigin } from '@/lib/google-auth';
import { emptyVault, validVault } from '@/lib/vault';

export const config = { api: { bodyParser: { sizeLimit: '2mb' } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'PUT'].includes(req.method || '')) { res.setHeader('Allow', 'GET, PUT'); res.status(405).json({ error: 'Method not allowed.' }); return; }
  try {
    const session = await readSession(req, res);
    if (!session.user) { res.status(401).json({ error: 'Sign in to open your private vault.' }); return; }
    if (!process.env.DATABASE_URL) throw new Error('Vault database is not configured.');
    const sql = neon(process.env.DATABASE_URL, { fetchOptions: { cache: 'no-store' } });
    const owner = session.user.id;
    if (req.method === 'GET') {
      const rows = await sql`SELECT revision, data FROM mailmark_vaults WHERE owner_id = ${owner}`;
      res.status(200).json(rows[0] || { revision: 0, data: emptyVault() });
      return;
    }
    requireSameOrigin(req);
    const body: unknown = req.body;
    if (!body || typeof body !== 'object' || !('revision' in body) || typeof body.revision !== 'number' ||
      !Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647 || !('data' in body) || !validVault(body.data) ||
      Buffer.byteLength(JSON.stringify(body.data)) > 1500000) {
      res.status(400).json({ error: 'Invalid vault. Limits: 500 notes, 200 folders, 100,000 characters per note, 1.5 MB total.' }); return;
    }
    const data = JSON.stringify(body.data);
    const rows = body.revision === 0
      ? await sql`INSERT INTO mailmark_vaults (owner_id, data) VALUES (${owner}, ${data}::jsonb) ON CONFLICT DO NOTHING RETURNING revision`
      : await sql`UPDATE mailmark_vaults SET data = ${data}::jsonb, revision = revision + 1, updated_at = now()
          WHERE owner_id = ${owner} AND revision = ${body.revision} RETURNING revision`;
    if (!rows.length) { res.status(409).json({ error: 'Another device saved changes. Download your local copy before loading the cloud version.' }); return; }
    res.status(200).json(rows[0]);
  } catch (error) {
    if (!(error instanceof AuthError)) console.error('Vault request failed:', error instanceof Error ? error.name : 'storage_error');
    res.status(error instanceof AuthError ? error.status : 503).json({ error: error instanceof AuthError ? error.message : 'Vault storage is unavailable. Your unsynced changes remain on this device.' });
  }
}
