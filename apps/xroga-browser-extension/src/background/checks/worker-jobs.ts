import { openDB } from 'idb';

export type Job = { id: string; instruction?: string; label: string; state: string; after?: string[]; windowId?: number; tabId?: number; result?: string; outcome?: string; conversationId?: string; createdAt?: number; startedAt?: number; endedAt?: number };
// The worker job table lives in IndexedDB (local/job-table.ts); this reads the same store the product writes.
export const readJobs = async (): Promise<Job[]> => {
  const db = await openDB('xroga-worker-jobs', 1, { upgrade(d) { if (!d.objectStoreNames.contains('jobs')) d.createObjectStore('jobs', { keyPath: 'id' }); } });
  try { return (await db.getAll('jobs')) as Job[]; } finally { db.close(); }
};
