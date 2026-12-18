'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/documents';

interface AccountUser { id: string; name: string; email: string }
interface AccountSession { configured: boolean; authOrigin: string; user: AccountUser | null; driveConnected: boolean; expiresAt: number | null }
const callbackErrors: Record<string, string> = {
  access_denied: 'Google sign-in was cancelled or permission was declined. You can try again.',
  invalid_state: 'The sign-in attempt expired or cookies were blocked. Please sign in again.',
  wrong_account: 'Use the account already signed in to connect Drive, or sign out to switch accounts.',
  drive_permission: 'File access was not granted. Connect Google Drive and approve access to selected files.',
  identity: 'Google could not verify the account. Please sign in again.',
  google_error: 'Google sign-in could not finish. The site owner should check the client secret and authorized redirect URI.',
};

async function accountRequest(path: string, body?: object, signal?: AbortSignal) {
  const response = await fetch(`/api/auth/${path}`, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal,
    headers: body ? { 'Content-Type': 'application/json', 'X-MailMark-Request': '1' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Account service is unavailable. Please try again.');
  return result;
}

export function useGoogleAccount() {
  const [session, setSession] = useState<AccountSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  const sessionRequest = useRef(0);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const request = ++sessionRequest.current;
    try {
      const value: AccountSession = await accountRequest('session', undefined, signal);
      if (alive.current && !signal?.aborted && sessionRequest.current === request) { setSession(value); setError(''); }
    } catch (reason) {
      if (alive.current && !signal?.aborted && sessionRequest.current === request) setError(errorMessage(reason));
    } finally { if (alive.current && !signal?.aborted && sessionRequest.current === request) setLoading(false); }
  }, []);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    void refresh(controller.signal);
    const onFocus = () => void refresh(controller.signal);
    window.addEventListener('focus', onFocus);
    return () => { alive.current = false; controller.abort(); window.removeEventListener('focus', onFocus); };
  }, [refresh]);

  const signIn = useCallback(async (drive = false) => {
    setBusy(true); setError('');
    try {
      const result = await accountRequest('google', { intent: drive ? 'drive' : 'signin' });
      const url = new URL(result.url);
      if (url.origin !== 'https://accounts.google.com') throw new Error('Google returned an invalid sign-in address.');
      window.location.assign(url.href);
    } catch (reason) { setError(errorMessage(reason)); setBusy(false); }
  }, []);

  const signOut = useCallback(async () => {
    sessionRequest.current++;
    setBusy(true); setError('');
    try {
      await accountRequest('logout', {});
      sessionRequest.current++;
      setSession(previous => previous ? { ...previous, user: null, driveConnected: false, expiresAt: null } : null);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }, []);

  const getDriveToken = useCallback(async (signal: AbortSignal): Promise<string> => {
    try {
      const result = await accountRequest('drive-token', {}, signal);
      if (typeof result.accessToken !== 'string') throw new Error('Google did not return file access. Connect Drive again.');
      return result.accessToken;
    } catch (reason) {
      if (!signal.aborted) void refresh();
      throw reason;
    }
  }, [refresh]);

  return { session, loading, busy, error, refresh, signIn, signOut, getDriveToken };
}

export type GoogleAccount = ReturnType<typeof useGoogleAccount>;
export function googleCallbackError(code: string) { return callbackErrors[code] || 'Google sign-in could not finish. Please try again.'; }
