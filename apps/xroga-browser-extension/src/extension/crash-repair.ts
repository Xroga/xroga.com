// A run that broke (a fault inside the extension, a request that failed while it was starting) is started again from its saved state by itself, so the person's
// task does not sit failed until they notice. A few times only, then the fault is shown. What is the person's to decide is never retried.
export const CRASH_RESTARTS = 2;
export const CRASH_WINDOW_MS = 30 * 60_000;
export const CRASH_KEY = 'xroga_crash_repair';
export const CRASH_NOTE = 'Self-repair: something inside the extension failed and the run started again from its saved state. Look at the page again, then continue the task from where it stopped; do the step that failed another way, and never repeat a write whose delivery is unknown.';

const THEIRS = /time or turn limit|allowance|did not pass|no model|not configured|sign(?:ed)?[- ]?in|log ?in|authoriz|blocked|DATA_DENIED|RUN_INACTIVE|UNAUTHORIZED|could not open a web page|permission|forbidden|\b40[123]\b/i;

/** False for what another try cannot change: a limit, a sign-in, a permission, a decision. */
export function worthRestarting(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return !THEIRS.test(`${typeof code === 'string' ? code : ''} ${message}`);
}

interface Store {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

/** Counts one restart for this conversation; false when it has had its share lately. Kept in storage, so a restarting worker cannot loop. */
export async function takeRestart(conversationId: string, store: Store = chrome.storage.local as unknown as Store, now: number = Date.now()): Promise<boolean> {
  const raw = (await store.get(CRASH_KEY))[CRASH_KEY];
  const table = raw && typeof raw === 'object' ? (raw as Record<string, number[]>) : {};
  for (const [id, times] of Object.entries(table)) {
    const recent = times.filter(t => now - t < CRASH_WINDOW_MS);
    if (recent.length) table[id] = recent;
    else delete table[id];
  }
  const mine = table[conversationId] ?? [];
  if (mine.length >= CRASH_RESTARTS) return false;
  table[conversationId] = [...mine, now];
  await store.set({ [CRASH_KEY]: table });
  return true;
}
