// `known_sites`: the person's own address book of places worth checking, each with what data lives there and, when the site has one, a search address with {query} in it. Before a web
// search the agent looks here; a search address takes it to the results in one step, skipping the homepage and the search box. The idea is the "known sites" directory of the CANChat
// agent (ScottSyms/Browser-Agent, whose design was read; no code taken); written here. Everything is kept on this device. Adding or removing an entry asks first: a page must not
// be able to put an address in the book that the agent later trusts.
export const KNOWN_SITES_KEY = 'xroga_known_sites_v1';

/** The careers pages of well-known employers and job boards (FSB's career site guides, MIT: scripts/build-careers-index.mjs): built in, read only, behind the person's own entries. */
export async function builtinSites(): Promise<KnownSite[]> {
  try {
    const j = ((await import('./data/careers-index.json')) as unknown as { default: { rows: Array<[string, string, string]> } }).default;
    return j.rows.map(([name, url, ats]) => ({ name, url, description: `Jobs and careers at ${name}: open positions and applications${ats ? ` (applications run on ${ats})` : ''}. Built in.`, addedAt: 0 }));
  } catch {
    return [];
  }
}
/** The person's entries first, then the built-in ones whose name they have not used. */
async function everySite(mine: KnownSite[]): Promise<KnownSite[]> {
  const used = new Set(mine.map(m => m.name.toLowerCase()));
  return [...mine, ...(await builtinSites()).filter(b => !used.has(b.name.toLowerCase()))];
}

export interface KnownSite {
  name: string;
  url: string;
  description: string;
  /** An address with {query} where the search words go, for example https://en.wikipedia.org/w/index.php?search={query} */
  searchUrl?: string;
  addedAt: number;
}

export function checkAddress(raw: string, needQuery = false): { ok: true; url: string } | { ok: false; reason: string } {
  let u: URL;
  try { u = new URL(needQuery ? raw.replace('{query}', 'QUERY') : raw); } catch { return { ok: false, reason: 'that is not an address' }; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))) return { ok: false, reason: 'only https addresses are kept (or http for this computer)' };
  if (u.username || u.password) return { ok: false, reason: 'an address with a name or password in it is not kept' };
  if (needQuery && !raw.includes('{query}')) return { ok: false, reason: 'a search address needs {query} where the search words go' };
  return { ok: true, url: needQuery ? raw : u.href };
}

export async function loadSites(): Promise<KnownSite[]> {
  try {
    const v = (await chrome.storage.local.get(KNOWN_SITES_KEY))[KNOWN_SITES_KEY];
    return Array.isArray(v) ? (v as KnownSite[]) : [];
  } catch {
    return [];
  }
}
async function saveSites(list: KnownSite[]): Promise<void> {
  if (list.length) await chrome.storage.local.set({ [KNOWN_SITES_KEY]: list });
  else await chrome.storage.local.remove(KNOWN_SITES_KEY);
}

const tokens = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []);

/** Sites ranked by how many of the words of the question appear in the name (most weight), the description and the address. */
export function rankSites(list: readonly KnownSite[], question: string, limit = 10): KnownSite[] {
  const q = [...new Set(tokens(question))];
  if (!q.length) return [];
  return list
    .map(s => {
      const name = new Set(tokens(s.name));
      const rest = new Set([...tokens(s.description), ...tokens(s.url)]);
      return { s, score: q.reduce((n, w) => n + (name.has(w) ? 3 : 0) + (rest.has(w) ? 1 : 0), 0) };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.s);
}

export const KNOWN_SITES_TOOL = {
  name: 'known_sites',
  source: 'agent' as const,
  group: 'acting' as const,
  description:
    'The person\'s address book of places worth checking, each with what lives there and, when it has one, a search address. Look here before a general web search: action search (words of the question) lists the best matches; open (site name and optional query) gives the address to go to, jumping straight to the results when the site has a search address; list shows all. add (name, url, description, optional searchUrl with {query}) and remove (name) change the book and ask first: add only what the person told you or asked you to keep; describe what DATA lives there, not what the site is.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['search', 'open', 'list', 'add', 'remove'] },
      query: { type: 'string', maxLength: 300 },
      name: { type: 'string', maxLength: 80 },
      url: { type: 'string', maxLength: 500 },
      description: { type: 'string', maxLength: 500 },
      searchUrl: { type: 'string', maxLength: 500 },
    },
    required: ['action'],
    additionalProperties: false,
  },
};

const line = (s: KnownSite) => `- ${s.name}: ${s.url}${s.searchUrl ? ` (search: ${s.searchUrl})` : ''}\n    ${s.description}`;

export function resolveOpen(site: KnownSite, query: string): string {
  return site.searchUrl && query.trim() ? site.searchUrl.replace('{query}', encodeURIComponent(query.trim())) : site.url;
}

export async function runKnownSites(args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
  const fail = (text: string) => ({ text: `error: ${text}`, isError: true });
  const list = await loadSites();
  const action = args.action;
  const all = await everySite(list);
  if (action === 'list') return { text: `${list.length} of the person's own sites${list.length ? `:\n${list.map(line).join('\n')}` : ' (add keeps a site the person names)'}\n${all.length - list.length} built-in careers pages (search finds them by company name or the word jobs).`, isError: false };
  if (action === 'search') {
    const hits = rankSites(all, String(args.query ?? ''));
    return { text: hits.length ? `Best matches for the question:\n${hits.map(line).join('\n')}\nGo to one with action open (it uses the site's search address when it has one).` : 'No known site matches. Use a general search.', isError: false };
  }
  const name = String(args.name ?? '').trim();
  if (action === 'open') {
    const site = all.find(s => s.name.toLowerCase() === name.toLowerCase());
    if (!site) return fail(`no known site is named "${name}". action list shows them.`);
    const to = resolveOpen(site, String(args.query ?? ''));
    return { text: `Go to ${to}${site.searchUrl && args.query ? ' (the site\'s results for the question, no search box needed)' : ''}.`, isError: false };
  }
  if (action === 'remove') {
    const next = list.filter(s => s.name.toLowerCase() !== name.toLowerCase());
    if (next.length === list.length) return fail(`no known site is named "${name}"`);
    await saveSites(next);
    return { text: `Removed "${name}".`, isError: false };
  }
  if (action !== 'add') return fail('action is search, open, list, add or remove');
  if (!name) return fail('add needs a name');
  const url = checkAddress(String(args.url ?? ''));
  if (!url.ok) return fail(url.reason);
  const description = String(args.description ?? '').trim();
  if (description.length < 8) return fail('add needs a description of what data lives there (a sentence), since that is what the book is searched by');
  let searchUrl: string | undefined;
  if (args.searchUrl) {
    const s = checkAddress(String(args.searchUrl), true);
    if (!s.ok) return fail(s.reason);
    searchUrl = s.url;
  }
  const next = [{ name, url: url.url, description: description.slice(0, 500), ...(searchUrl ? { searchUrl } : {}), addedAt: Date.now() }, ...list.filter(s => s.name.toLowerCase() !== name.toLowerCase())];
  await saveSites(next);
  return { text: `Kept "${name}"${searchUrl ? ' with its search address' : ''}. ${next.length} known sites.`, isError: false };
}
