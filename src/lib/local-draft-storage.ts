// Failed email writes stay available when the composer unmounts during navigation.
const pending = new Map<string, string>();
export function saveLocalDraft(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); pending.delete(key); return true; }
  catch { pending.set(key, value); return false; }
}
export function readLocalDraft(key: string, initial: string): { value: string; saved: boolean } {
  if (pending.has(key)) return { value: pending.get(key)!, saved: false };
  try {
    const value = localStorage.getItem(key);
    if (value !== null) return { value, saved: true };
    return { value: initial, saved: saveLocalDraft(key, initial) };
  } catch { pending.set(key, initial); return { value: initial, saved: false }; }
}
export function retryPendingLocalDrafts(): boolean {
  for (const [key, value] of pending) saveLocalDraft(key, value);
  return pending.size === 0;
}
export function hasPendingLocalDrafts(): boolean { return pending.size > 0; }
