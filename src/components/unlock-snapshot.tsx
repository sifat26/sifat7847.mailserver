'use client';

import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';

export default function UnlockSnapshot({ busy, error, onUnlock, onCancel }: {
  busy: boolean; error: string; onUnlock: (password: string) => void; onCancel: () => void;
}) {
  const [password, setPassword] = useState('');
  return <form className="mx-auto flex max-w-md flex-col gap-4 px-6 py-16" onSubmit={(event) => {
    event.preventDefault(); onUnlock(password); setPassword('');
  }}>
    <h1 className="text-xl font-semibold">Password-protected snapshot</h1>
    <p className="text-sm text-muted-foreground">Ask the sender for the password. Your browser decrypts the document; the password is never sent to our server.</p>
    <label htmlFor="unlock-password" className="text-sm">Snapshot password</label>
    <Input id="unlock-password" type="password" autoComplete="off" required maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Unlocking...' : 'Unlock snapshot'}</Button>
    <Button type="button" variant="ghost" onClick={onCancel}>Open your workspace</Button>
  </form>;
}
