'use client';

import { useEffect } from 'react';
import { allArchiveEntries, putArchiveEntries } from '@/lib/chatArchiveStore';
import { syncChatsToDevice } from '@/lib/chatDeviceSync';
import { sidebarChatPage } from '@/lib/sidebarOrganization';

/** Once the page has settled, brings this device's copy of the account's chats up to date. Nothing to press. */
export function ChatDeviceSync({ userId }: { userId: string }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      // The device keeps one store per account: never copy into another account's.
      if (localStorage.getItem('xroga-cache-owner') !== userId) return;
      void syncChatsToDevice(userId, (from, size, since) => sidebarChatPage(userId, from, size, since), { all: allArchiveEntries, put: putArchiveEntries })
        .catch(() => undefined);   // offline or signed out: the next visit brings it
    }, 10_000);
    return () => clearTimeout(timer);
  }, [userId]);
  return null;
}
