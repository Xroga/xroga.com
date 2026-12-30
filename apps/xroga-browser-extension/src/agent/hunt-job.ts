// One lead hunt run in code from start to finish: the model names the offer, the places, the kinds of business and the demand words once, and this
// walks every place, reads every site for its published e-mail and saves each lead as it is found, until the count asked for is reached or nothing
// is left to read. A 200-lead hunt was 30+ model turns of one search or one site list each (2026-12-24: 7 searches, 2 leads saved, then "not
// reachable"); here it is one call whose progress the person watches.
import { ACCEPT_PARAM, INDIVIDUALS_PARAM, DIRECT_KINDS, windowDays } from './task-spec';
import type { Judged } from './intent-judge';
import type { AgentTool } from './tools';
import type { Business } from './prospects';
import type { SiteContacts } from './contacts';
import type { FoundAddress, Seeker } from './email-finder';
import type { WebStats } from './hunt-web';
import { closedTo, deeper, pageStats, type PagePost, type PageStats } from './hunt-pages';
import type { HuntAsk, Opportunity } from './opportunities';
import { kindsFor } from './opportunities';
import type { Wider, WidenState } from './hunt-widen';
import { recall, remember, type MemoryStore } from './hunt-memory';

export const HUNT_TOOL: AgentTool = {
  name: 'hunt_leads',
  source: 'agent',
  group: 'working',
  description:
    'Find many leads in ONE call that works until the count is reached. With queries it finds people who asked: it searches the public sources, then keeps ' +
    'going in rounds with new phrasings and new communities it works out for this business, and reads each author\'s profile and own site for the e-mail they publish. ' +
    'It also opens the search and newest-post pages of many sites at once in the person\'s own Chrome, with the accounts they are signed in to, and names the sites that need an account. ' +
    'With places and kinds it walks the map (a country or region is opened into its towns) and reads each business\'s own site; a business on the map has asked for nothing, so for people who need or posted for a service give queries (and communities) and no kinds. Every lead is saved as it is found. ' +
    'Only leads that meet the request count: with needEmail, a buyer without a published e-mail is saved apart as pending (with the way to reach them) and never fills the count. ' +
    'Use it for any hunt of more than a handful of leads, then write_grid fromLeads true for a sheet. Nothing is guessed: only addresses a site, profile or post publishes.',
  parameters: {
    type: 'object',
    properties: {
      target: { type: 'integer', minimum: 1, description: 'How many leads are wanted' },
      offer: { type: 'string', maxLength: 800, description: 'What the person sells, for judging posts' },
      places: {
        type: 'array',
        items: { type: 'string', maxLength: 200 },
        description: "Towns, cities, regions or countries, in the person's order. The map walk needs kinds with them: places alone search nothing",
      },
      kinds: {
        type: 'array',
        items: { type: 'string', maxLength: 80 },
        description:
          'OpenStreetMap tags of the businesses that would buy it (shop=bakery, office=lawyer, amenity=dentist, craft=plumber…)',
      },
      queries: {
        type: 'array',
        items: { type: 'string', maxLength: 200 },
        description: 'Words a buyer would post ("need a website for my shop"): demand posts are searched too',
      },
      withoutWebsite: {
        type: 'boolean',
        description: 'Only businesses with no website of their own (they keep their phone and any e-mail the map has)',
      },
      needEmail: { type: 'boolean', description: 'Only leads with a published e-mail count (default true: keep it when the person wants to e-mail them). Set false when they asked how to reach people without asking for e-mail addresses (a post link, a reply or a message reaches them: individuals who posted a need rarely publish one), asked for no e-mail, or named a platform where buyers are reached through the site' },
      sources: { type: 'array', items: { type: 'string' }, description: 'Built-in sources of find_opportunities to use, when the person named or excluded platforms; left out, all that hold what this request counts' },
      communities: { type: 'array', items: { type: 'string', maxLength: 300 }, description: 'Addresses of forums, communities or blogs where these buyers talk, if you know some: searched from the first round' },
      sinceDays: { type: 'integer', minimum: 1, description: 'Demand posts this recent, in days. Left out, the window the person named in their request is used (30 when they named none)' },
      accept: ACCEPT_PARAM,
      individuals: INDIVIDUALS_PARAM,
      people: { type: 'string', maxLength: 600, description: 'When the person wants to reach certain people or companies who have not asked for anything (decision makers by role, recruiters, partners, firms of a kind): who they are, with role, trade and place. Pages that list them are found and read' },
      decisionMaker: { type: 'boolean', description: 'With places and kinds: only businesses whose own site names an owner, founder, director or other person who decides count; the lead carries that name and role' },
      maxReplies: { type: 'integer', minimum: 0, description: 'When the person wants buyers few others have reached: the most replies, comments or bids a post may already have. Posts that show no number still count' },
      onlyAsking: {
        type: 'boolean',
        description: 'Only people who asked (posts), no map businesses. True by default when queries are given: a business on a map has not asked for anything. Set false when the person also accepts businesses that only fit (cold outreach, local prospects)',
      },
    },
    required: ['target'],
    additionalProperties: false,
  },
};

import { authorKey, routeFor, type AuthorContact, type AuthorPost } from './author-contacts';

export interface HuntDeps {
  signal: AbortSignal;
  progress?: (line: string) => void;
  businesses: (place: string, kinds: string[]) => Promise<{ area: string; list: Business[] } | { error: string }>;
  towns: (region: string) => Promise<string[]>;
  contacts: (sites: string[]) => Promise<SiteContacts[]>;
  /** Demand posts judged as buyers, with the e-mail they hold if any. */
  posts?: (ask: HuntAsk) => Promise<Array<Opportunity & { email?: string; judged?: Judged | null }>>;
  /** The ordinary search pages of a source that refused its data address, to be read in the person's tab like any other page. */
  standIn?: (queries: string[], sinceDays: number) => string[];
  /** Buyers found on the open web in the person's own browser: searched, judged and read (hunt-web.ts). `seen` is this hunt's memory of pages read. */
  web?: (ask: { queries: string[]; boards?: string[]; offer: string; sinceDays: number; accept: ReturnType<typeof kindsFor> }, seen: Set<string>, stats: WebStats) => Promise<Array<Opportunity & { judged?: Judged | null }>>;
  /** Buyers on sites' own search and newest-post pages, many open at once in the person's signed-in Chrome (hunt-pages.ts). */
  pages?: (ask: { pages: string[]; offer: string; people?: string; sinceDays: number; accept: ReturnType<typeof kindsFor> }, seen: Set<string>, stats: PageStats) => Promise<PagePost[]>;
  /** New phrasings and communities for the next round, worked out from what was searched and what it gave (hunt-widen.ts). Without it one round is searched. */
  widen?: (state: WidenState) => Promise<Wider>;
  /** Communities that gave this device reachable buyers before, best first, and where this hunt's yields are added. */
  places?: { best: () => Promise<string[]>; past?: () => Promise<string[]>; add: (yields: Array<{ place: string; asks: number; mail: number }>) => Promise<void> };
  /** The person's own request, for what it fixes for the task (the window, see task-spec.ts). */
  request?: string;
  /** The public profiles of post authors: the e-mails and websites each author published there (author-contacts.ts). */
  authors?: (posts: AuthorPost[]) => Promise<Map<string, AuthorContact>>;
  /** The day a post was published, for one whose listing shows no date (hunt-web.ts postedOn). */
  postedOn?: (url: string) => Promise<string | undefined>;
  /** Looks up who a buyer is and the address they publish elsewhere (email-finder.ts), for those whose post, profile and own site showed none. */
  lookUp?: (seekers: Seeker[], enough: () => boolean) => Promise<Map<string, FoundAddress>>;
  /** Saves leads; returns how many were new to the book. */
  save: (leads: Array<Record<string, unknown>>) => Promise<number>;
  /** What this conversation's hunt has read so far, so one cut short goes on (hunt-memory.ts). */
  memory?: MemoryStore;
  /** Websites and e-mails already in the lead book, so a second hunt brings new ones. */
  known: () => Promise<Set<string>>;
}

const KIND_CALL = 6;
const PLACES_AT_ONCE = 6;
const SITES_AT_ONCE = 12;
/** Rounds in a row that brought no lead that counts before the hunt says these routes are used up and hands back what it has. */
/** What a hunt may still take after Stop, to finish a save under way. */
const STOP_GRACE_MS = 3_000;
const DRY_ROUNDS = 3;
/** The kinds in which the buyer asks for a supplier; the others show a need without asking. */
const EXPLICIT = new Set<string>(DIRECT_KINDS);
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const keyOf = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/+$/, '');

export async function huntLeads(input: unknown, deps: HuntDeps): Promise<{ text: string; isError: boolean }> {
  const args = (input ?? {}) as Record<string, unknown>;
  const target = Math.max(1, Math.floor(Number(args.target) || 0));
  const strs = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : []);
  const places = strs(args.places);
  const kinds = strs(args.kinds);
  const queries = strs(args.queries);
  const offer = String(args.offer ?? '').trim();
  const needEmail = args.needEmail !== false;
  const withoutWebsite = args.withoutWebsite === true;
  const sources = strs(args.sources);
  const people = String(args.people ?? '').trim();
  const maxReplies = args.maxReplies === undefined || args.maxReplies === null ? undefined : Math.max(0, Math.floor(Number(args.maxReplies) || 0));
  const onlyAsking = args.onlyAsking === true || (args.onlyAsking !== false && queries.length > 0 && !people);
  const named = windowDays(deps.request);
  const sinceDays = Math.max(1, Math.floor(Number(args.sinceDays) || named || 30));
  const accept = kindsFor(args.accept, sources, args.individuals);
  const firstDay = new Date(Date.now() - sinceDays * 86_400_000).toISOString().slice(0, 10);
  if (!Number(args.target))
    return { text: 'error INVALID_ARGUMENT\ntarget (how many leads) is needed.', isError: true };
  if (!(places.length && kinds.length) && !queries.length && !people)
    return {
      text: 'error INVALID_ARGUMENT\nGive places and kinds (businesses on the map), queries (demand posts), people (who to reach), or several of them.',
      isError: true,
    };

  const seen = await deps.known().catch(() => new Set<string>());
  let saved = 0;
  let asking = 0;
  let askingMail = 0;
  // What was saved, counted here so the person's answer needs no second read of the lead book (a live hunt spent 8 of its 20 turns re-reading and parsing
  // the book only to count e-mails and sources, 2026-12-24).
  let savedMail = 0;
  const bySource = new Map<string, number>();
  // Real buyers who do not meet the request (no published e-mail, or no date shown when a window was named): saved apart, never counted.
  let pending = 0;
  const pendingWhy = new Map<string, number>();
  const yields = new Map<string, { asks: number; mail: number }>();
  type Post = Opportunity & { email?: string; judged?: Judged | null; cold?: boolean };
  const reserve: Post[] = [];
  // The person named the platforms, or wants only such projects: then they are the hunt itself.
  const wantsMarketplace = sources.length > 0 || accept.every(k => k === 'marketplace_project');
  const authorStats = { read: 0, profileMail: 0, siteMail: 0, lookedUp: 0, lookedMail: 0 };
  let reserved = 0;
  const notes: string[] = [];
  let fromReserve = 0;
  const pageInfo = pageStats();
  const webStats: WebStats = { searches: 0, results: 0, opened: 0, buyers: 0 };
  const done = () => saved + reserved >= target || deps.signal.aborted;
  const tell = (where: string) => deps.progress?.(`${saved} of ${target} leads saved · ${where}`);

  /** Saves the rows that meet the request, up to the count; returns how many. */
  const keep = async (rows: Array<Record<string, unknown>>, asked = false): Promise<number> => {
    const fresh = rows.filter(r => {
      if (needEmail && !r.email) return false;
      const keys = [r.email, r.website, r.url].filter(Boolean).map(v => keyOf(String(v)));
      if (!keys.length || keys.some(k => seen.has(k))) return false;
      keys.forEach(k => seen.add(k));
      return true;
    });
    // Places run side by side: room is taken before the save is awaited, so the count asked for is met, not passed.
    const take = fresh.slice(0, Math.max(0, target - saved - reserved));
    if (!take.length) return 0;
    reserved += take.length;
    try {
      const added = await deps.save(take);
      saved += added;
      if (added) {
        const mail = Math.min(added, take.filter(r => r.email).length);
        savedMail += mail;
        for (const r of take.slice(0, added)) { const k = /^https?:/.test(String(r.source ?? '')) ? 'OpenStreetMap' : String(r.source ?? 'map'); bySource.set(k, (bySource.get(k) ?? 0) + 1); }
        if (asked) { asking += added; askingMail += mail; }
      }
      return added;
    } finally {
      reserved -= take.length;
    }
  };

  /** A real buyer who does not meet the request yet: kept with the way to reach them, outside the count. */
  const setAside = async (rows: Array<Record<string, unknown>>, why: string) => {
    if (deps.signal.aborted) return;
    const fresh = rows.filter(r => !seen.has(keyOf(String(r.url))) && !!seen.add(keyOf(String(r.url))));
    if (!fresh.length) return;
    const added = await deps.save(fresh.map(r => ({ ...r, tags: ['pending'], note: why })));
    pending += added;
    pendingWhy.set(why, (pendingWhy.get(why) ?? 0) + added);
  };

  // Demand posts and the map run at the same time: neither waits for the other, and a source that fails in one never stops the other.
  const lead = (p: Post, extra: Record<string, unknown> = {}) => ({
    name: p.author || p.title,
    url: p.url,
    source: p.source,
    fit: p.title.slice(0, 160) || p.text.slice(0, 160),
    published_at: p.posted,
    intent: p.cold ? 'weak_inferred' : p.judged && !EXPLICIT.has(p.judged.kind) ? 'strong_inferred' : 'explicit',
    evidence: p.text.slice(0, 300) || p.title,
    ...(p.replies !== undefined ? { signals: [`${p.replies} replies or bids when read`] } : {}),
    ...extra,
  });

  /** One round's buyers: the address in the post, then the author's profile, then the author's own sites; whoever has none is set aside with the route. */
  /** Everyone found so far, each once: a source that shows the same people again has brought nothing new. */
  const met = new Set<string>();
  /** Buyers whose post is older than the days asked for: left out, and said so. */
  let older = 0;
  const reach = async (found: Post[], last = false): Promise<number> => {
    let counted = 0;
    // On a marketplace the buyer is reached only by bidding there. Unless the hunt is for those, those projects wait until direct buyers have been searched
    // for, and fill only what is still missing then (live, 2026-12-24: 21 of 25 were Freelancer projects, saved before anyone else was read).
    const spare = found.filter(p => !last && !wantsMarketplace && p.judged?.kind === 'marketplace_project');
    reserve.push(...spare);
    // A buyer many have already answered is set aside when the person asked for ones few have reached, and only then.
    const crowded = maxReplies === undefined ? [] : found.filter(p => !spare.includes(p) && (p.replies ?? 0) > maxReplies);
    await setAside(crowded.map(p => lead(p, { route: routeFor(p) })), `already has more than ${maxReplies} replies or bids`);
    const posts = found.filter(p => !spare.includes(p) && !crowded.includes(p));
    // Someone asking for a service counts only with a date inside the window (the person's, or 30 days): an undated post can be a year old.
    if (deps.postedOn) await Promise.all(posts.filter(p => !p.cold && !p.posted).map(async p => { const day = await deps.postedOn!(p.url).catch(() => undefined); if (day) p.posted = day; }));
    older += posts.filter(p => !p.cold && p.posted && p.posted < firstDay).length;
    const inDays = posts.filter(p => p.cold || !p.posted || p.posted >= firstDay);
    const dated = named || onlyAsking ? inDays.filter(p => p.cold || p.posted) : inDays;
    // A buyer whose post still shows no date does not count, but is looked up like the others: a missing date must not cost the address too.
    const undated = inDays.filter(p => !dated.includes(p));
    const mailed = new Set<Post>();
    const row = async (list: Array<[Post, Record<string, unknown>]>) => {
      for (const [p, extra] of list) if (extra.email) mailed.add(p);
      counted += await keep(list.map(([p, extra]) => lead(p, extra)), true);
    };
    for (const p of inDays) met.add(p.url);
    const inPost = (p: Post) => p.email || p.text.match(EMAIL)?.[0];
    await row(dated.filter(inPost).map(p => [p, { email: inPost(p), route: 'email', email_source: p.url }]));
    let open = inDays.filter(p => !mailed.has(p) && !(undated.includes(p) && inPost(p)));
    let profiles = new Map<string, AuthorContact>();
    if (open.length && deps.authors && !done()) {
      tell(`reading the profiles of ${open.length} buyers`);
      profiles = await deps.authors(open).catch(() => profiles);
      authorStats.read += open.length;
      const direct = open.filter(p => !undated.includes(p) && profiles.get(authorKey(p))?.emails.length);
      authorStats.profileMail += direct.length;
      await row(direct.map(p => { const c = profiles.get(authorKey(p))!; return [p, { email: c.emails[0], route: 'email', email_source: c.emailFrom ?? c.profile, email_verification: 'published_in_author_profile' }]; }));
      open = open.filter(p => !mailed.has(p));
    }
    // The author's own sites: those their profile links, and the one their post names as theirs (only when the post really holds it).
    const siteOf = new Map<string, Post>();
    /** Addresses of buyers whose post shows no date: kept with them in the pending list. */
    const found0 = new Map<Post, Record<string, unknown>>();
    for (const p of open) {
      const said = p.judged?.site?.replace(/^https?:\/\//i, '').replace(/[).,;]+$/, '');
      const own = said && p.text.toLowerCase().includes(said.toLowerCase()) ? [`https://${said}`] : [];
      // The page of a job ad, tender or news item names its organization; a community post's page names only the platform, so it is not read for an address.
      const page = p.judged && ['hiring_staff', 'public_tender', 'business_change'].includes(p.judged.kind) ? [p.url] : [];
      for (const site of [...(profiles.get(authorKey(p))?.sites ?? []), ...own, ...page]) if (!siteOf.has(site)) siteOf.set(site, p);
    }
    const list = [...siteOf.keys()];
    const chunks = Array.from({ length: Math.ceil(list.length / SITES_AT_ONCE) }, (_, i) => list.slice(i * SITES_AT_ONCE, (i + 1) * SITES_AT_ONCE));
    const forms = new Map<Post, string>();
    for (const chunk of chunks) {
      if (done()) break;
      const found = await deps.contacts(chunk).catch(() => []);
      await row(found.flatMap((c): Array<[Post, Record<string, unknown>]> => {
        const p = siteOf.get(c.entry);
        if (!p || mailed.has(p)) return [];
        const form = c.read.find(u => /contact/i.test(u));
        if (undated.includes(p)) { if (c.emails[0]) found0.set(p, { email: c.emails[0], email_source: c.emailPages?.[c.emails[0]] ?? c.read[0] ?? c.entry, email_verification: 'published_on_official_site' }); return []; }
        if (!c.emails[0]) { if (form) forms.set(p, form); return []; }
        authorStats.siteMail++;
        mailed.add(p);
        return [[p, { email: c.emails[0], website: c.site ?? c.entry, route: 'email', email_source: c.emailPages?.[c.emails[0]] ?? c.read[0] ?? c.entry, email_verification: 'published_on_official_site' }]];
      }));
      tell("reading the buyers' own websites");
    }
    // Still no address: who they are is worked out from their own words and looked up, the clearest buyers first.
    const unreached = needEmail && deps.lookUp && !done() ? dated.filter(p => !mailed.has(p) && !/^\[?deleted\]?$/i.test(p.author ?? '')).sort((a, b) => (b.judged?.intent ?? 0) - (a.judged?.intent ?? 0)) : [];
    if (unreached.length) {
      tell(`looking up who ${unreached.length} buyers are`);
      authorStats.lookedUp += unreached.length;
      const found = await deps.lookUp!(unreached.map(p => ({ key: p.url, title: p.title, text: p.text, url: p.url, ...(p.author ? { name: p.author } : {}) })), done).catch((e: unknown) => (notes.push(`look-up: ${(e as Error).message}`), new Map<string, FoundAddress>()));
      const matched = unreached.flatMap((p): Array<[Post, Record<string, unknown>]> => {
        const f = found.get(p.url);
        if (f?.form && !forms.has(p)) forms.set(p, f.form);
        return f?.email ? [[p, { email: f.email, route: 'email', email_source: f.from, email_verification: 'published_on_matched_page', ...(f.site ? { website: f.site } : {}), note: `address found by looking up the buyer: ${f.from}` }]] : [];
      });
      authorStats.lookedMail += matched.length;
      await row(matched);
    }
    await setAside(undated.map(p => {
      const c = profiles.get(authorKey(p));
      const mail = inPost(p) ? { email: inPost(p), email_source: p.url } : c?.emails.length ? { email: c.emails[0], email_source: c.emailFrom ?? c.profile, email_verification: 'published_in_author_profile' } : found0.get(p);
      return lead(p, { route: mail ? 'email' : routeFor(p), ...mail });
    }), 'the post shows no date, so it cannot be counted in the days asked for');
    for (const p of inDays) {
      const y = yields.get(p.source) ?? { asks: 0, mail: 0 };
      y.asks++;
      if (mailed.has(p)) y.mail++;
      yields.set(p.source, y);
    }
    const left = dated.filter(p => !mailed.has(p)).map(p => lead(p, { route: routeFor(p, forms.get(p)), ...(forms.has(p) ? { contact_page: forms.get(p) } : {}) }));
    if (needEmail) await setAside(left, 'no published e-mail found in the post, the author\'s profile or their own site');
    else counted += await keep(left, true);
    return counted;
  };

  // Rounds: while one round's buyers are being reached, the next is already searching with new phrasings and communities. The hunt ends when the count is
  // met, or when several rounds in a row brought nothing that counts, never at a fixed number of rounds or minutes.
  let rounds = 0;
  const usedQueries: string[] = [];
  const usedPlaces: string[] = [];
  const usedPages: string[] = [];
  const list = () => [...yields].map(([place, y]) => ({ place, ...y })).sort((x, y) => (needEmail ? y.mail - x.mail : 0) || y.asks - x.asks);
  const about0 = `${people} ${offer || queries.join(' ')}`.trim();
  const before = await recall(deps.memory, about0);
  usedQueries.push(...(before?.queries ?? []));
  usedPages.push(...(before?.pages ?? []));
  const readPosts = new Set<string>([...(before?.pages ?? []), ...(before?.posts ?? [])]);
  const keepPlace = () => remember(deps.memory, { offer: about0, queries: usedQueries, pages: [...(before?.pages ?? []), ...pageInfo.handled], posts: [...readPosts].filter(u => !usedPages.includes(u)) });
  const closedSites = () => closedTo(pageInfo);
  const siteGave = () => [...pageInfo.gave].sort((a, b) => b[1].fit - a[1].fit).map(([site, g]) => `${site} ${g.fit}/${g.pages}`);
  /** The sites' own pages of one plan, read apart from everything else so none of them holds the hunt. */
  const readPages = async (pages: string[] | undefined, about: string, read: Set<string>, who?: string, asked = false): Promise<number> => {
    if (!deps.pages || !pages?.length || (sources.length && !asked)) return 0;
    usedPages.push(...pages);
    tell(`opening ${pages.length} pages on ${new Set(pages.map(p => p.split('/')[2])).size} sites`);
    const found = await deps.pages({ pages, offer: about, sinceDays, accept, ...(who ? { people: who } : {}) }, read, pageInfo);
    let counted = await reach(found);
    await keepPlace();
    // A site that gave people is asked the hunt's other phrases at once, for as long as that brings more.
    if (found.length && !done()) counted += await readPages(deeper(pageInfo.good, [...queries, ...usedQueries], [...usedPages, ...read]), about, read, who);
    return counted;
  };
  // People and companies to reach who asked for nothing: their listings are planned, opened and read round after round, by the same rule for when it ends.
  const listed = (async () => {
    if (!people || !deps.pages || !deps.widen) return;
    const about = `${offer || (deps.request ?? '')}${places.length ? `\nWanted in: ${places.join(', ')}` : ''}`;
    const read = readPosts;
    for (let dry = 0; !done() && dry < DRY_ROUNDS; ) {
      const next = await deps.widen({ request: deps.request ?? '', offer, queries: [], communities: [], yields: list(), needEmail, people, pages: usedPages, closed: closedSites(), gave: siteGave() }).catch(() => null);
      const pages = next?.pages?.filter(p => !read.has(p)) ?? [];
      if (!pages.length) break;
      dry = (await readPages(pages, about, read, people)) ? 0 : dry + 1;
    }
  })();
  const demand = (async () => {
    if (!queries.length || !deps.posts) return;
    const where = places.length ? `\nBuyers are wanted in: ${places.join(', ')}` : '';
    let next: Wider = { queries, communities: [...strs(args.communities), ...(sources.length ? [] : await deps.places?.best().catch(() => []) ?? [])] };
    const past = (await deps.places?.past?.().catch(() => [])) ?? [];
    const read = readPosts;
    const plan = (): Promise<Wider> => deps.widen!({ request: deps.request ?? '', offer, queries: usedQueries.length ? usedQueries : queries, communities: usedPlaces, pages: usedPages, closed: closedSites(), gave: siteGave(), yields: list(), needEmail, ...(past.length ? { past } : {}) });
    // The first round's open-web searches are planned while the public sources are read; the rest of that plan is the second round, so nothing is asked twice.
    let early: Promise<Wider | null> | null = (deps.web || deps.pages) && deps.widen && !sources.length ? Promise.resolve().then(plan).catch(() => null) : null;
    const reaching: Array<Promise<number>> = [];
    let dry = 0;
    let metBefore = 0;
    while (!done() && (next.queries.length || next.communities.length || next.web?.length || next.pages?.length)) {
      rounds++;
      const ask = next.queries.length ? next.queries : usedQueries.slice(-6);
      tell(`searching, round ${rounds}: ${ask.slice(0, 3).join(', ')}${next.communities.length ? ` · ${next.communities.length} communities` : ''}`);
      const about = `${offer || (deps.request ?? '')}${where}`;
      const planned = early;
      const onWeb = (async (): Promise<number> => {
        if (!deps.web || sources.length) return 0;
        const said = next.web?.length ? next.web : planned ? (await planned)?.web : undefined;
        const queriesNow = said?.length ? said : ask;
        usedQueries.push(...(said ?? []));
        return reach(await deps.web({ queries: queriesNow, offer: about, sinceDays, accept }, read, webStats));
      })().catch((e: unknown) => (notes.push(`web round: ${(e as Error).message}`), 0));
      const onPages = (async () => readPages(next.pages ?? (await planned)?.pages, about, read))().catch((e: unknown) => (notes.push(`site pages: ${(e as Error).message}`), 0));
      // Communities with no open search or feed are read from their own list of newest topics, apart from the searches so a slow engine never holds them.
      const onBoards = deps.web && !sources.length && next.communities.length
        ? deps.web({ queries: [], boards: next.communities, offer: about, sinceDays, accept }, read, webStats).then(p => reach(p)).catch((e: unknown) => (notes.push(`boards: ${(e as Error).message}`), 0))
        : Promise.resolve(0);
      // Phrases new to the hunt go to every place; a community new to the hunt is also asked the first phrases.
      const found = await deps
        .posts({ queries: ask, offer: about, sinceDays, accept, sources, communities: next.communities })
        .catch((e: unknown) => (notes.push(`round ${rounds}: ${(e as Error).message}`), [] as Post[]));
      usedQueries.push(...next.queries);
      usedPlaces.push(...next.communities);
      // A source that just refused is read as the person would read it: its own search page, newest first, in their tab.
      const refusedPages = (deps.standIn?.(ask, sinceDays) ?? []).filter(u => !usedPages.includes(u) && !read.has(u));
      const onRefused = readPages(refusedPages, about, read, undefined, true).catch((e: unknown) => (notes.push(`refused sources: ${(e as Error).message}`), 0));
      reaching.push(Promise.all([reach(found).catch((e: unknown) => (notes.push(`contacts: ${(e as Error).message}`), 0)), onWeb, onBoards, onPages, onRefused]).then(all => all.reduce((a, b) => a + b, 0)));
      // The round before the last is settled by now: whether it brought anything decides if these routes still give.
      const settled = reaching.length > 1 ? await reaching[reaching.length - 2]! : 1;
      // With an address required, a round that met new buyers though none had one is only half dry: these places give, so the hunt stays with them twice
      // as long. With no address required, new people who still did not count are not a reason to keep the person waiting.
      dry = settled ? 0 : dry + (needEmail && met.size > metBefore ? 0.5 : 1);
      metBefore = met.size;
      if (done() || dry >= DRY_ROUNDS || !deps.widen || sources.length) {
        // The buyers still being reached may meet the count, or, when the person named the platforms, are all there is to search with these phrases.
        await Promise.all(reaching);
        if (!deps.widen || done() || dry >= DRY_ROUNDS) break;
      }
      tell('working out where else these buyers are');
      const waiting = early;
      early = null;
      const drawn = waiting ? await waiting : null;
      if (drawn) {
        // Its web searches have run; its phrases (on the web too) and communities have not.
        next = { queries: drawn.queries, communities: drawn.communities };
        if (next.queries.length || next.communities.length) continue;
      }
      next = await plan().catch((e: unknown) => (notes.push(`next round: ${(e as Error).message}`), { queries: [], communities: [] }));
      if (sources.length) next = { queries: next.queries, communities: [] };
    }
    await Promise.all(reaching);
    // A marketplace hides its buyers' addresses, so with an e-mail required only a project that writes one can count.
    const spares = reserve.filter(p => !needEmail || p.email || EMAIL.test(p.text));
    if (spares.length && !done()) {
      const before = saved;
      await reach(spares.sort((a, b) => (b.judged?.intent ?? 0) - (a.judged?.intent ?? 0)), true);
      fromReserve = saved - before;
    }
  })();

  // The map: place by place, several at once, each place's sites read for their published address.
  const queue = onlyAsking ? [] : [...places];
  const opened = new Set<string>();
  const retried = new Map<string, number>();
  let walked = 0;
  const kindCalls: string[][] = [];
  for (let i = 0; i < kinds.length; i += KIND_CALL) kindCalls.push(kinds.slice(i, i + KIND_CALL));
  const one = async (place: string) => {
    for (const ks of kindCalls) {
      if (done()) return;
      const got = await deps.businesses(place, ks).catch((e: unknown) => ({ error: (e as Error).message }));
      if ('error' in got) {
        // A region the map lists as one area is opened into its towns, so "USA" or "UK" walks every city.
        if (!opened.has(place) && /PLACE_NOT_FOUND|too large|timeout|MAP_UNAVAILABLE/i.test(got.error)) {
          opened.add(place);
          const towns = await deps.towns(place).catch(() => []);
          if (towns.length) {
            queue.push(...towns);
            return;
          }
        }
        // A busy map server (504, timeout) is not the end of a place: it goes to the back of the queue and is asked again once the others have had their
        // turn (a 600-lead hunt stopped at 30 because two in three map calls answered 504, 2026-12-24).
        if (/MAP_UNAVAILABLE|504|502|503|timeout|busy/i.test(got.error) && (retried.get(place) ?? 0) < 3) {
          retried.set(place, (retried.get(place) ?? 0) + 1);
          await new Promise(r => setTimeout(r, 3_000 * (retried.get(place) ?? 1)));
          queue.push(place);
          return;
        }
        notes.push(`${place}: ${got.error.split('\n')[0]!.slice(0, 120)}`);
        return;
      }
      const list = got.list.filter(b => (withoutWebsite ? !b.website : true));
      await keep(
        list
          .filter(b => (b.email && !(args.decisionMaker === true && b.website)) || (withoutWebsite && b.phone && !needEmail))
          .map(b => ({
            name: b.name,
            company: b.name,
            email: b.email,
            phone: b.phone,
            website: b.website,
            address: b.address,
            source: 'OpenStreetMap',
            ...(b.email ? { email_source: 'https://www.openstreetmap.org', email_verification: 'listed_in_authoritative_directory' } : {}),
            fit: `${ks.join(', ')} in ${got.area}`,
            intent: 'weak_inferred',
          })),
      );
      const toRead = withoutWebsite ? [] : list.filter(b => b.website && (!b.email || args.decisionMaker === true) && !seen.has(keyOf(b.website)));
      for (let i = 0; i < toRead.length && !done(); i += SITES_AT_ONCE) {
        const chunk = toRead.slice(i, i + SITES_AT_ONCE);
        const found = await deps.contacts(chunk.map(b => b.website!)).catch(() => []);
        const byEntry = new Map(found.map(c => [c.entry, c]));
        await keep(
          chunk.filter(b => args.decisionMaker !== true || byEntry.get(b.website!)?.people?.length).map(b => {
            const c = byEntry.get(b.website!);
            return {
              name: b.name,
              company: b.name,
              email: c?.emails[0],
              ...(c?.people?.[0] ? { name: c.people[0].name, signals: [`${c.people[0].name}, ${c.people[0].title} (named on the company's own site)`] } : {}),
              phone: b.phone ?? c?.phones[0],
              website: b.website,
              ...(c?.emails[0] ? { email_source: c.read[0] ?? c.site, email_verification: 'published_on_official_site' } : {}),
              address: b.address,
              source: c?.read[0] ?? 'OpenStreetMap',
              fit: `${ks.join(', ')} in ${got.area}`,
              intent: 'weak_inferred',
            };
          }),
        );
        tell(`${place}: ${Math.min(i + SITES_AT_ONCE, toRead.length)} of ${toRead.length} sites read`);
      }
    }
  };
  const map = (async () => {
    // A country given as a place is opened into its towns before the walk when the map cannot list it whole.
    // The places named take turns, town by town: "USA and UK" walks New York, London, Los Angeles, Birmingham..., so a count met early still spans every
    // place asked for (all of one country's towns were walked before the next, and a 200-lead hunt for the USA and UK came back with UK towns only, 2026-12-24).
    const groups = await Promise.all(
      queue.map(async p => {
        if (/,/.test(p)) return [p];
        const towns = await deps.towns(p).catch(() => []);
        if (!towns.length) return [p];
        opened.add(p);
        return towns;
      }),
    );
    queue.length = 0;
    for (let round = 0; groups.some(g => round < g.length); round++) for (const g of groups) if (round < g.length) queue.push(g[round]!);
    const running = new Set<Promise<void>>();
    while ((queue.length || running.size) && !done()) {
      while (queue.length && running.size < PLACES_AT_ONCE && !done()) {
        const place = queue.shift()!;
        walked++;
        const job = one(place).finally(() => running.delete(job));
        running.add(job);
        tell(place);
      }
      if (running.size) await Promise.race(running);
    }
    await Promise.all(running);
  })();
  // Stop ends the hunt within seconds even when a page or a search is stuck: what is saved is saved, and the report is still given.
  const stopped = new Promise<void>(resolve => {
    const soon = () => setTimeout(resolve, STOP_GRACE_MS);
    if (deps.signal.aborted) soon();
    else deps.signal.addEventListener('abort', soon, { once: true });
  });
  await Promise.race([stopped, Promise.all([
    listed.catch((e: unknown) => void notes.push(`people: ${(e as Error).message}`)),
    demand.catch((e: unknown) => void notes.push(`posts: ${(e as Error).message}`)),
    map.catch((e: unknown) => void notes.push(`map: ${(e as Error).message}`)),
  ])]);

  await keepPlace();
  await deps.places?.add(list()).catch(() => undefined);
  const left = queue.length;
  const walls = [...pageInfo.check].filter(s => !pageInfo.gave.get(s)?.fit);
  const what = needEmail ? 'leads with a published e-mail' : 'leads';
  const end = deps.signal.aborted
    ? `Stopped: ${saved} of ${target} new ${what} are saved.`
    : saved >= target
      ? `Done: ${saved} new ${what} saved, the count asked for.`
      : `${saved} of ${target} new ${what} saved, ${target - saved} short.${rounds ? ` ${rounds} rounds were searched${rounds > DRY_ROUNDS ? ' and the last ones brought nothing new that counts' : ''}.` : ''} Never report the pending ones as part of the count. Go on by other routes: web_search in the person's own tabs on sites with no open search (LinkedIn posts, Facebook and Slack groups, X, niche boards), or call again with other phrasings, communities${places.length ? '' : ', places and kinds'}; what is saved stays and nothing is found twice.`;
  return {
    text: [
      `hunt_leads · ${end}`,
      saved ? `Counted: ${saved} (${savedMail} with a published e-mail), by source: ${[...bySource].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', ')}. These counts are final: no need to list the book to count them.` : '',
      asking ? `${asking} of them asked for it in a post of the last ${sinceDays} days (${askingMail} with a published e-mail).` : '',
      saved - asking > 0 ? `${saved - asking} are businesses that fit the offer but asked for nothing: say so plainly.` : '',
      needEmail && !done() && authorStats.read ? 'If the person did not require an e-mail address, call again with needEmail false: each of these buyers can be reached through their post.' : '',
      authorStats.read ? `Of ${authorStats.read} buyers whose posts held no address, ${authorStats.profileMail} publish one in their profile and ${authorStats.siteMail} on their own website.` : '',
      authorStats.lookedUp ? `${authorStats.lookedUp} more were looked up on the web by who they are: ${authorStats.lookedMail} have a published address there.` : '',
      webStats.searches ? `Searched the open web in the person's Chrome: ${webStats.searches} searches, ${webStats.results} results, ${webStats.opened} pages opened, ${webStats.buyers} buyers there.${webStats.blocked ? ` ${webStats.blocked}` : ''}` : '',
      before ? `This went on from the hunt already under way in this chat: ${before.pages.length} pages and ${before.posts.length} posts read then were not read again.` : '',
      pageInfo.opened ? `Opened ${pageInfo.opened} pages of sites themselves in the person's Chrome, up to ${pageInfo.atOnce} at once: ${pageInfo.posts} posts, ${pageInfo.buyers} that fit.` : '',
      older ? `Left out: ${older} buyers whose posts are older than the days asked for.` : '',
      pageInfo.signIn.size ? `Sign-in needed: ${[...pageInfo.signIn].join(', ')}. The hunt chose these because this person's clients are likely there, and they show their posts, or more of them, only to someone signed in. Never pass over this: ask the person now, by site name and in their own language: "This site is asking me to sign in. Sign in here, or tell me to create the account, and I will bring you clients from it too." Open the site's sign-in page in their tab for it. With no account, open its sign-up page and fill in everything up to the password; they type the password, any code or human check, and accept the terms. When they say it is done, call hunt_leads again: it goes on from here and opens those sites.` : '',
walls.length ? `These sites asked for a human check: ${walls.join(', ')}. Ask the person to pass it in their own tab when they want clients from there; the next hunt opens them again.` : '',
      fromReserve ? `${fromReserve} are marketplace projects, used only to fill what direct buyers left open: say so.` : '',
      pending ? `Pending, not counted: ${pending} more buyers who asked (${[...pendingWhy].map(([w, n]) => `${n}: ${w}`).join('; ')}). They are in the lead book tagged pending, each with their post link and how to reach them. Tell the person, and offer to reach them in their own signed-in tabs (a reply, a direct message, a contact form), at the permission level they set.` : '',
      yields.size ? `What each place gave (buyers / with e-mail): ${list().slice(0, 12).map(y => `${y.place} ${y.asks}/${y.mail}`).join(', ')}.` : '',
      `${walked ? `${walked} places walked${left ? `, ${left} not reached` : ''}. ` : ''}They are in the lead book; a sheet takes them with write_grid fromLeads true${needEmail ? ' (withEmail true leaves the pending ones out)' : ''}, a file with leads csv${needEmail ? ' has_email true' : ''}.`,
      notes.length
        ? `Not read: ${notes.slice(0, 8).join('; ')}${notes.length > 8 ? ` and ${notes.length - 8} more` : ''}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
    isError: false,
  };
}
