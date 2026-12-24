/**
 * Remembers a reconnect in progress between the Plugins page and the sign-in callback, which may run in a popup.
 * Only the app and the new connection's id are kept, for at most 15 minutes.
 */
export type PendingReconnect = { toolkit: string; connectedAccountId: string; startedAt: number };

const KEY = 'xroga:plugin-reconnect';
const MAX_AGE_MS = 15 * 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function store(storage?: Store): Store | null {
  if (storage) return storage;
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function rememberReconnect(toolkit: string, connectedAccountId: string, storage?: Store, now = Date.now()): void {
  if (!/^[A-Za-z0-9_-]{2,80}$/.test(toolkit) || !/^ca_[A-Za-z0-9_-]{4,80}$/.test(connectedAccountId)) return;
  store(storage)?.setItem(KEY, JSON.stringify({ toolkit, connectedAccountId, startedAt: now }));
}

/** Returns the pending reconnect once and forgets it; stale or malformed entries are dropped. */
export function takeReconnect(storage?: Store, now = Date.now()): PendingReconnect | null {
  const target = store(storage);
  const raw = target?.getItem(KEY);
  target?.removeItem(KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingReconnect>;
    if (
      typeof value.toolkit !== 'string' || !/^[A-Za-z0-9_-]{2,80}$/.test(value.toolkit) ||
      typeof value.connectedAccountId !== 'string' || !/^ca_[A-Za-z0-9_-]{4,80}$/.test(value.connectedAccountId) ||
      typeof value.startedAt !== 'number' || now - value.startedAt > MAX_AGE_MS || value.startedAt > now
    ) return null;
    return value as PendingReconnect;
  } catch {
    return null;
  }
}

/** Finishes a reconnect, retrying while the provider is still activating the new sign-in. */
export async function finishReconnectWithRetry(
  pending: PendingReconnect,
  finish: (toolkit: string, connectedAccountId: string) => Promise<{ retired: number }>,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  attempts = 5,
): Promise<{ retired: number }> {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await finish(pending.toolkit, pending.connectedAccountId);
    } catch (error) {
      last = error;
      if (!/not finished yet/i.test(error instanceof Error ? error.message : '')) break;
      await wait(1500 * (attempt + 1));
    }
  }
  throw last instanceof Error ? last : new Error('Could not finish reconnecting.');
}
