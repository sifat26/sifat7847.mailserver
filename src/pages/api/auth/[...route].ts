import type { NextApiRequest, NextApiResponse } from 'next';
import { AuthError, authConfiguration, beginAuthorization, completeAuthorization, currentDriveToken, readFlow, readSession, requireSameOrigin, validateFlow } from '@/lib/google-auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const route = Array.isArray(req.query.route) ? req.query.route.join('/') : req.query.route;
  const method = route === 'session' || route === 'callback/google' ? 'GET' : 'POST';
  if (!['session', 'google', 'callback/google', 'drive-token', 'logout'].includes(route || '')) {
    res.status(404).json({ error: 'Account endpoint not found.' }); return;
  }
  if (req.method !== method) { res.setHeader('Allow', method); res.status(405).json({ error: 'Method not allowed.' }); return; }
  try {
    const configuration = authConfiguration();
    if (route === 'callback/google') {
      const flow = await readFlow(req, res);
      try {
        validateFlow(flow, req.query.state);
        const intent = flow.intent;
        const pending = { ...flow };
        flow.destroy();
        if (req.query.error) throw new AuthError(req.query.error === 'access_denied' ? 'access_denied' : 'google_error', 'Google sign-in was not completed.');
        if (typeof req.query.code !== 'string') throw new AuthError('google_error', 'Google did not return an authorization code.');
        const session = await readSession(req, res);
        const authenticated = await completeAuthorization(req.query.code, pending, session);
        Object.assign(session, authenticated);
        await session.save();
        res.redirect(303, `/?auth=success${intent === 'drive' ? '&drive=1' : ''}`);
      } catch (error) {
        flow.destroy();
        const code = error instanceof AuthError ? error.code : 'google_error';
        if (!(error instanceof AuthError)) console.error('Google OAuth callback failed; check client credentials and callback configuration.');
        res.redirect(303, `/?authError=${encodeURIComponent(code)}`);
      }
      return;
    }
    if (method === 'POST') requireSameOrigin(req);
    const session = await readSession(req, res);
    if (route === 'session') {
      res.status(200).json({ configured: true, authOrigin: configuration.origin, user: session.user || null,
        driveConnected: Boolean(session.user && session.drive && (session.drive.refreshToken || session.drive.expiresAt > Date.now())), expiresAt: session.expiresAt || null });
    } else if (route === 'google') {
      const intent = req.body?.intent === 'drive' ? 'drive' : 'signin';
      const { url, flow: pending } = await beginAuthorization(intent, session.user);
      const flow = await readFlow(req, res);
      Object.assign(flow, pending);
      await flow.save();
      res.status(200).json({ url });
    } else if (route === 'drive-token') {
      try {
        const drive = await currentDriveToken(session);
        await session.save();
        res.status(200).json({ accessToken: drive.accessToken, expiresAt: drive.expiresAt });
      } catch (error) {
        if (error instanceof AuthError && session.user) await session.save();
        throw error;
      }
    } else if (route === 'logout') {
      session.destroy();
      (await readFlow(req, res)).destroy();
      res.status(200).json({ ok: true });
    }
  } catch (error) {
    if (!(error instanceof AuthError)) console.error('Google account endpoint failed.');
    res.status(error instanceof AuthError ? error.status : 500).json({ code: error instanceof AuthError ? error.code : 'server_error',
      error: error instanceof AuthError ? error.message : 'Account service is unavailable. Try again shortly.' });
  }
}
