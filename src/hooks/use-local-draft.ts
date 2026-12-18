'use client';

import { useCallback, useEffect, useState } from 'react';
import { readLocalDraft, saveLocalDraft } from '@/lib/local-draft-storage';

export function useLocalDraft(key: string, initial: string) {
  const [value, setValue] = useState(initial);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(true);
  const save = useCallback((text: string) => { const ok = saveLocalDraft(key, text); setSaved(ok); return ok; }, [key]);
  useEffect(() => {
    const draft = readLocalDraft(key, initial);
    setValue(draft.value); setSaved(draft.saved); setReady(true);
  }, [key, initial]);
  const update = useCallback((text: string) => { setValue(text); save(text); }, [save]);
  return { value, update, ready, saved, save: () => save(value) };
}
