// Which parts of a site hold their text in the plain HTML and which only show it in a real tab, learned as pages are read. A hunt opens hundreds of pages: asking the network
// first for a page that never answers there costs a round trip each time. This is the job of Crawlee's rendering type predictor (Apache-2.0), done here by counting per
// site section instead of its regression: a guess is only made after several equal results, and one page in ten is still tried the other way, so a site that changes is noticed.
const KEY = 'xroga_page_kinds_v1';
const SECTIONS = 2_000;
const SURE = 3;
const RECHECK = 10;

type Seen = [plain: number, tab: number, skipped: number];
let loading: Promise<Map<string, Seen>> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** The site and the first part of the path, without numbers: /t/123 and /t/456 are one section. */
export function sectionOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}/${(u.pathname.split('/')[1] ?? '').replace(/\d+/g, '#').slice(0, 40)}`;
  } catch { return ''; }
}

const load = (): Promise<Map<string, Seen>> => (loading ??= (async () => {
  // Learning is a help, never a condition: without the store a hunt reads as it always did.
  try {
    const v = (await chrome.storage.local.get(KEY))[KEY] as Array<[string, Seen]> | undefined;
    return new Map(Array.isArray(v) ? v : []);
  } catch { return new Map<string, Seen>(); }
})());

/** True when this section has only ever shown its text in a tab. */
export async function needsTab(url: string): Promise<boolean> {
  const s = (await load()).get(sectionOf(url));
  if (!s || s[1] < SURE || s[0] > 0) return false;
  return ++s[2] % RECHECK !== 0;
}

export async function learnKind(url: string, kind: 'plain' | 'tab'): Promise<void> {
  const map = await load();
  const key = sectionOf(url);
  if (!key) return;
  const s = map.get(key) ?? [0, 0, 0];
  // The latest behaviour counts: a site that starts to answer plainly is read plainly again at once.
  if (kind === 'plain') { s[0]++; s[1] = 0; } else { s[1]++; if (s[1] >= SURE) s[0] = 0; }
  map.delete(key);
  map.set(key, s);
  while (map.size > SECTIONS) map.delete(map.keys().next().value!);
  clearTimeout(timer);
  timer = setTimeout(() => void (async () => chrome.storage.local.set({ [KEY]: [...map] }))().catch(() => undefined), 1_000);
}
export function forgetKinds(): Promise<void> { loading = null; clearTimeout(timer); return chrome.storage.local.remove(KEY); }
