import type { NextApiRequest, NextApiResponse } from 'next';
import backend from '../../../server';
import { AuthError, readSession, requireSameOrigin } from '@/lib/google-auth';

export const config = { api: { bodyParser: false, externalResolver: true } };

// Only the site's operator (or an explicit server-side allowlist) may use its SMTP account.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).json({ error: 'Method not allowed.' }); return; }
  try {
    requireSameOrigin(req);
    const session = await readSession(req, res);
    if (!session.user) { res.status(401).json({ error: 'Sign in with an authorized account to send email.' }); return; }
    const allowed = (process.env.MAIL_ALLOWED_SENDERS || process.env.MAIL_USER || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
    if (!allowed.includes(session.user.email.toLowerCase())) { res.status(403).json({ error: 'This account is not authorized to send from the site mailbox. You can still compose and copy email HTML.' }); return; }
    Object.assign(res, { locals: { mailAuthorized: true } });
    backend(req, res);
  } catch (error) {
    res.status(error instanceof AuthError ? error.status : 503).json({ error: error instanceof AuthError ? error.message : 'Email authorization is unavailable. Try again later.' });
  }
}
