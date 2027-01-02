'use client';

import { useEffect } from 'react';
import { useWorkspaceIdentity } from '@/components/layout/WorkspaceIdentityContext';
import { FIRST_TOUCH_KEY } from '@/lib/firstTouch';

/** Once per browser session for a signed-in person: hands the remembered arrival to the website's own server. */
export function RecordVisit() {
  const identity = useWorkspaceIdentity();
  useEffect(() => {
    if (identity.status !== 'authenticated' || !identity.userId) return;
    const sentKey = `xroga-visit-${identity.userId}`;
    try {
      if (sessionStorage.getItem(sentKey)) return;
      sessionStorage.setItem(sentKey, '1');
      void fetch('/api/first-touch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: localStorage.getItem(FIRST_TOUCH_KEY) ?? '{}' })
        .catch(() => { /* counted on a later visit */ });
    } catch { /* storage blocked */ }
  }, [identity.status, identity.userId]);
  return null;
}
