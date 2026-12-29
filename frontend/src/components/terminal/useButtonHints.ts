'use client';

import { useCallback, useEffect, useState } from 'react';

export type ButtonHint = 'speak' | 'send';
const KEY = 'xroga:composer-hints-used';
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };

/** The small words under Speak and Send that show a newcomer what they do, until each has been used once. */
export function useButtonHints() {
  // Nothing is shown until the browser says what was already used, so a hint never flashes and vanishes.
  const [used, setUsed] = useState<string[] | null>(null);
  useEffect(() => setUsed(read()), []);
  const dismiss = useCallback((hint: ButtonHint) => {
    const next = [...new Set([...read(), hint])];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private window: the hint returns next time */ }
    setUsed(next);
  }, []);
  return { show: { speak: used !== null && !used.includes('speak'), send: used !== null && !used.includes('send') }, dismiss };
}
