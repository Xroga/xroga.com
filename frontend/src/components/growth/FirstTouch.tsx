'use client';

import { useEffect } from 'react';
import { FIRST_TOUCH_KEY, readTouch } from '@/lib/firstTouch';

/** Remembers how this browser first arrived. Sends nothing. */
export function FirstTouch() {
  useEffect(() => {
    try {
      if (!localStorage.getItem(FIRST_TOUCH_KEY)) localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(readTouch(window.location.href, document.referrer)));
    } catch { /* storage blocked: the visit is simply not attributed */ }
  }, []);
  return null;
}
