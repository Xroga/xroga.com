// "The Excel tab is open": the person points at a tab they already have, so it joins the task at the start instead of the agent not seeing it and opening the site again.
// Universal: the words are matched against each open tab's OWN address, never a list of sites. It needs the message to speak of a tab or of something being open,
// and one tab per site joins: the one used last.
export interface OpenTab { id?: number; url?: string; lastAccessed?: number }

const POINTS_AT_OPEN = /\btabs?\b|\balready open(ed)?\b|\bis open\b|\bopen(ed)? in\b/i;
const GENERIC = new Set(['www', 'app', 'apps', 'web', 'com', 'org', 'net', 'cloud', 'docs', 'online', 'co', 'io', 'ai', 'my', 'go', 'new', 'tab', 'open']);

export function namedTabs(text: string, tabs: readonly OpenTab[]): number[] {
  if (!POINTS_AT_OPEN.test(text)) return [];
  const words = new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const best = new Map<string, OpenTab>();
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || !/^https?:/i.test(tab.url ?? '')) continue;
    let host: string;
    try {
      host = new URL(tab.url!).hostname.toLowerCase();
    } catch {
      continue;
    }
    const labels = host.split('.').slice(0, -1).filter(l => l.length >= 3 && !GENERIC.has(l));
    if (!labels.some(l => words.has(l))) continue;
    const seen = best.get(host);
    if (!seen || (tab.lastAccessed ?? 0) > (seen.lastAccessed ?? 0)) best.set(host, tab);
  }
  return [...best.values()].map(t => t.id!);
}
