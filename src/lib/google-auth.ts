import { randomBytes, timingSafeEqual } from 'node:crypto';
import { OAuth2Client, CodeChallengeMethod, type Credentials, type TokenPayload } from 'google-auth-library';
import { getIronSession, type SessionOptions } from 'iron-session';
import type { NextApiRequest, NextApiResponse } from 'next';
import { DRIVE_SCOPE } from './google-drive';

const SESSION_TTL = 7 * 24 * 60 * 60;
const FLOW_TTL = 10 * 60;

export interface GoogleUser { id: string; name: string; email: string }
export interface GoogleSession {
  user?: GoogleUser;
  expiresAt?: number;
  drive?: { accessToken: string; refreshToken?: string; expiresAt: number };
}
export interface GoogleFlow {
  state?: string;
  verifier?: string;
  nonce?: string;
  startedAt?: number;
  intent?: 'signin' | 'drive';
  accountId?: string;
}

export class AuthError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}

export function authConfiguration() {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const password = process.env.AUTH_SECRET?.trim();
  const url = process.env.AUTH_URL?.trim() || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
  const origin = URL.canParse(url) ? new URL(url) : null;
  if (!clientId || !clientSecret || !password || password.length < 32 || !origin ||
    origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password ||
    (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && origin.hostname === 'localhost'))) {
    throw new AuthError('configuration', 'Google sign-in is not configured. The site owner must check the OAuth client, AUTH_URL, and AUTH_SECRET.', 503);
  }
  return { clientId, clientSecret, password, origin: origin.origin, secure: origin.protocol === 'https:' };
}

export function sessionOptions(flow = false): SessionOptions {
  const configuration = authConfiguration();
  return {
    password: configuration.password,
    cookieName: `${configuration.secure ? '__Host-' : ''}mailmark_${flow ? 'oauth' : 'session'}`,
    ttl: flow ? FLOW_TTL : SESSION_TTL,
    cookieOptions: { httpOnly: true, secure: configuration.secure, sameSite: 'lax', path: '/' },
  };
}

export async function readSession(req: NextApiRequest, res: NextApiResponse) {
  const session = await getIronSession<GoogleSession>(req, res, sessionOptions());
  if (session.user && (!session.expiresAt || session.expiresAt <= Date.now())) session.destroy();
  return session;
}

export function readFlow(req: NextApiRequest, res: NextApiResponse) {
  return getIronSession<GoogleFlow>(req, res, sessionOptions(true));
}

export function requireSameOrigin(req: NextApiRequest) {
  const { origin } = authConfiguration();
  if (req.headers.origin !== origin || req.headers.host !== new URL(origin).host || req.headers['x-mailmark-request'] !== '1') {
    throw new AuthError('origin', `Open ${origin} to manage your Google account, then try again.`, 403);
  }
}

function oauthClient() {
  const { clientId, clientSecret, origin } = authConfiguration();
  return new OAuth2Client({ clientId, clientSecret, redirectUri: `${origin}/api/auth/callback/google` });
}

export async function beginAuthorization(intent: 'signin' | 'drive', user?: GoogleUser) {
  const client = oauthClient();
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const flow: GoogleFlow = { state: randomBytes(32).toString('base64url'), nonce: randomBytes(32).toString('base64url'),
    verifier: codeVerifier, startedAt: Date.now(), intent, accountId: intent === 'drive' ? user?.id : undefined };
  const url = client.generateAuthUrl({
    scope: ['openid', 'email', 'profile', ...(intent === 'drive' ? [DRIVE_SCOPE] : [])],
    state: flow.state, nonce: flow.nonce, code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256, include_granted_scopes: true,
    access_type: intent === 'drive' ? 'offline' : 'online',
    prompt: intent === 'drive' ? 'consent' : 'select_account',
    login_hint: intent === 'drive' ? user?.email : undefined,
  });
  return { flow, url };
}

export function validateFlow(flow: GoogleFlow, state: unknown) {
  if (!flow.state || !flow.verifier || !flow.nonce || !flow.startedAt ||
    (flow.intent !== 'signin' && flow.intent !== 'drive') || Date.now() - flow.startedAt > FLOW_TTL * 1000 ||
    flow.startedAt > Date.now() || typeof state !== 'string' ||
    Buffer.byteLength(state) !== Buffer.byteLength(flow.state) ||
    !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))) {
    throw new AuthError('invalid_state', 'This sign-in attempt expired or could not be verified. Start sign-in again.');
  }
}

export function verifiedUser(payload: TokenPayload | undefined, nonce: string): GoogleUser {
  if (!payload?.sub || !payload.email || payload.email_verified !== true ||
    !('nonce' in payload) || payload.nonce !== nonce) {
    throw new AuthError('identity', 'Google did not return a verified account. Try signing in again.');
  }
  return { id: payload.sub, email: payload.email.slice(0, 254), name: (payload.name || payload.email).slice(0, 128) };
}

export async function completeAuthorization(code: string, flow: GoogleFlow, previous: GoogleSession) {
  const client = oauthClient();
  const { tokens } = await client.getToken({ code, codeVerifier: flow.verifier });
  if (!tokens.id_token || !flow.nonce) throw new AuthError('identity', 'Google did not return a verified account.');
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: authConfiguration().clientId });
  const user = verifiedUser(ticket.getPayload(), flow.nonce);
  if (flow.accountId && flow.accountId !== user.id) {
    throw new AuthError('wrong_account', 'Connect Drive using the account already signed in. To switch accounts, sign out first.');
  }
  const sameAccount = previous.user?.id === user.id;
  const driveGranted = tokens.scope?.split(' ').includes(DRIVE_SCOPE);
  if (flow.intent === 'drive' && (!driveGranted || !tokens.access_token)) {
    throw new AuthError('drive_permission', 'Google Drive permission was not granted. Sign-in remains available; connect Drive and approve file access.');
  }
  const drive = driveGranted && tokens.access_token ? {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || (sameAccount ? previous.drive?.refreshToken : undefined),
    expiresAt: tokens.expiry_date || Date.now() + 3600 * 1000,
  } : sameAccount ? previous.drive : undefined;
  return { user, drive, expiresAt: Date.now() + SESSION_TTL * 1000 };
}

export async function currentDriveToken(session: GoogleSession, refresh: (refreshToken: string) => Promise<Credentials> = refreshCredentials) {
  if (!session.user) throw new AuthError('signed_out', 'Sign in with Google to open your files.', 401);
  if (!session.drive) throw new AuthError('drive_permission', 'Connect Google Drive to authorize your files.', 403);
  if (session.drive.expiresAt > Date.now() + 60_000) return session.drive;
  if (!session.drive.refreshToken) {
    delete session.drive;
    throw new AuthError('drive_expired', 'Google Drive access expired. Connect Drive again.', 401);
  }
  let credentials: Credentials;
  try { credentials = await refresh(session.drive.refreshToken); }
  catch (error) {
    const code = error && typeof error === 'object' && 'response' in error && error.response && typeof error.response === 'object' &&
      'data' in error.response && error.response.data && typeof error.response.data === 'object' && 'error' in error.response.data ? error.response.data.error : undefined;
    if (code === 'invalid_grant') {
      delete session.drive;
      throw new AuthError('drive_expired', 'Google Drive access was revoked or expired. Connect Drive again.', 401);
    }
    throw new AuthError('google_unavailable', 'Google could not refresh file access. Try again shortly.', 502);
  }
  if (!credentials.access_token || !credentials.expiry_date || credentials.expiry_date <= Date.now()) {
    throw new AuthError('google_unavailable', 'Google returned incomplete file access. Try again shortly.', 502);
  }
  session.drive = { accessToken: credentials.access_token, refreshToken: credentials.refresh_token || session.drive.refreshToken, expiresAt: credentials.expiry_date };
  return session.drive;
}

async function refreshCredentials(refreshToken: string): Promise<Credentials> {
  const client = oauthClient();
  client.setCredentials({ refresh_token: refreshToken });
  return (await client.refreshAccessToken()).credentials;
}
