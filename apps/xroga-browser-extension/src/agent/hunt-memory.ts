// What a hunt has already read, kept on this device while it runs, so one cut short (Stop, a browser restart, a worker Chrome ended) goes on in the next
// call instead of reading the same pages again. Every lead is saved as it is found; this keeps the other half, the places. The rule is Crawlee's request
// queue's (apify/crawlee, Apache-2.0, written anew here): an address counts as handled only once it was really read, so an interrupted one comes back.
export interface HuntMemory { offer: string; at: number; queries: string[]; pages: string[]; posts: string[] }

/** Newest-post pages change, so a hunt picked up later than this starts afresh. */
const KEEP_MS = 12 * 3_600_000;
/** What is kept of the longest hunts: the latest addresses. */
const POSTS = 20_000;
const PAGES = 2_000;

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

/** Whether two descriptions are the same hunt: at least half of the shorter one's words are in the other (a model words its call anew each time). */
export function sameHunt(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)].sort((p, q) => p.size - q.size) as [Set<string>, Set<string>];
  return x.size > 0 && [...x].filter(w => y.has(w)).length * 2 >= x.size;
}

export interface MemoryStore { get(): Promise<HuntMemory | undefined>; set(m: HuntMemory): Promise<void> }

export async function recall(store: MemoryStore | undefined, offer: string, now = Date.now()): Promise<HuntMemory | null> {
  const kept = await store?.get().catch(() => undefined);
  return kept && now - kept.at < KEEP_MS && sameHunt(kept.offer, offer) ? kept : null;
}

export async function remember(store: MemoryStore | undefined, m: Omit<HuntMemory, 'at'>): Promise<void> {
  await store?.set({ ...m, at: Date.now(), queries: m.queries.slice(-300), pages: m.pages.slice(-PAGES), posts: m.posts.slice(-POSTS) }).catch(() => undefined);
}

/** One memory per conversation, for as long as the browser is open or until it is too old to matter. */
export const conversationMemory = (conversationId: string): MemoryStore => {
  const key = `xroga-hunt-${conversationId}`;
  return {
    get: async () => (await chrome.storage.local.get(key))[key] as HuntMemory | undefined,
    set: async m => {
      // The memories of older hunts are dropped as a new one is written, so they never pile up.
      const all = await chrome.storage.local.get(null);
      const old = Object.entries(all).filter(([k, v]) => k.startsWith('xroga-hunt-') && k !== key && Date.now() - ((v as HuntMemory).at ?? 0) > KEEP_MS).map(([k]) => k);
      if (old.length) await chrome.storage.local.remove(old);
      await chrome.storage.local.set({ [key]: m });
    },
  };
};
