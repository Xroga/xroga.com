import type { HuntMemory } from '../hunt-memory';
import { describe, expect, it } from 'vitest';
import { huntLeads, type HuntDeps } from '../hunt-job';
import { manageLeads, type Lead, type LeadStore } from '../leads';

const deps = (over: Partial<HuntDeps> = {}): HuntDeps & { saved: Array<Record<string, unknown>>; lines: string[] } => {
  const saved: Array<Record<string, unknown>> = [];
  const lines: string[] = [];
  return {
    saved,
    lines,
    signal: new AbortController().signal,
    progress: l => lines.push(l),
    towns: async r => (r === 'UK' ? ['London, UK', 'Leeds, UK', 'York, UK'] : []),
    businesses: async (place, kinds) =>
      place === 'UK' ? { error: 'MAP_UNAVAILABLE too large' } : { area: place, list: Array.from({ length: 10 }, (_, i) => ({ name: `${place} ${kinds[0]} ${i}`, website: `https://${place.split(',')[0]!.toLowerCase()}-${i}.test` })) },
    contacts: async sites => sites.map(s => ({ entry: s, site: s, emails: Number(s.match(/-(\d+)/)?.[1]) % 2 ? [] : [`hello@${new URL(s).host}`], phones: [], read: [`${s}/contact`] })),
    save: async leads => (saved.push(...leads), leads.length),
    known: async () => new Set(['london-0.test']),
    ...over,
  };
};

describe('hunt_leads', () => {
  it('opens a country into its towns, reads each site and stops at the count', async () => {
    const d = deps();
    const out = await huntLeads({ target: 7, places: ['UK'], kinds: ['shop=bakery'] }, d);
    expect(out.isError).toBe(false);
    expect(d.saved.length).toBe(7);
    expect(new Set(d.saved.map(l => l.email)).size).toBe(7);
    expect(d.saved.every(l => String(l.email).startsWith('hello@'))).toBe(true);
    expect(d.saved.some(l => l.website === 'https://london-0.test')).toBe(false);
    expect(out.text).toMatch(/Done: 7 new leads with a published e-mail/);
    expect(d.lines.some(l => /of 7 leads saved/.test(l))).toBe(true);
  });

  it('says how far it got when the places run out, and keeps what it saved', async () => {
    const d = deps();
    const out = await huntLeads({ target: 500, places: ['Leeds, UK'], kinds: ['shop=bakery'] }, d);
    expect(d.saved.length).toBe(5);
    expect(out.text).toMatch(/5 of 500 new leads with a published e-mail saved, 495 short/);
  });

  it('reads a refused source\'s own search page in the person\'s tab', async () => {
    const opened: string[] = [];
    const d = deps({ posts: async () => [], standIn: q => [`https://reddit.test/search/?q=${q[0]}`], pages: async ask => (opened.push(...ask.pages), []) });
    await huntLeads({ target: 3, offer: 'websites', queries: ['need a website'], needEmail: false }, d);
    expect(opened).toContain('https://reddit.test/search/?q=need a website');
  });

  it('saves buyers from demand posts first, with their words and date', async () => {
    const d = deps({ posts: async () => [{ source: 'reddit', title: 'Need a website for my cafe', text: 'Email me at owner@cafe.test', url: 'https://reddit.com/r/x/1', author: 'cafeowner', posted: '2026-12-22' }] });
    await huntLeads({ target: 1, queries: ['need a website'] }, d);
    expect(d.saved[0]).toMatchObject({ email: 'owner@cafe.test', intent: 'explicit', published_at: '2026-12-22' });
  });

  it('reaches an ask with no address through its author\'s profile: the bio e-mail, else the site the bio links', async () => {
    const posts = [
      { source: 'hackernews', title: 'Looking for a web developer', text: 'We need a new site', url: 'https://news.ycombinator.com/item?id=1', author: 'jane', posted: '2026-12-20' },
      { source: 'bluesky', title: '', text: 'need google ads help', url: 'https://bsky.app/profile/bob/post/2', author: 'bob', posted: '2026-12-21' },
      { source: 'reddit', title: 'anyone build shopify stores?', text: 'dm me', url: 'https://reddit.com/r/x/3', author: 'quiet', posted: '2026-12-22' },
    ];
    const d = deps({
      posts: async () => posts,
      authors: async () => new Map([
        ['hackernews:jane', { profile: 'https://news.ycombinator.com/user?id=jane', emails: ['jane@acme.test'], sites: [] }],
        ['bluesky:bob', { profile: 'https://bsky.app/profile/bob', emails: [], sites: ['https://bobshop-2.test'] }],
      ]),
      contacts: async sites => sites.map(s => ({ entry: s, site: s, emails: s.includes('bobshop') ? ['hello@bobshop-2.test'] : [], phones: [], read: [`${s}/contact`] })),
    });
    const out = await huntLeads({ target: 3, queries: ['need a website'], onlyAsking: true }, d);
    const by = (n: string) => d.saved.find(l => l.name === n);
    expect(by('jane')).toMatchObject({ email: 'jane@acme.test', email_source: 'https://news.ycombinator.com/user?id=jane', intent: 'explicit' });
    expect(by('bob')).toMatchObject({ email: 'hello@bobshop-2.test', website: 'https://bobshop-2.test', email_source: 'https://bobshop-2.test/contact' });
    expect(by('quiet')).toMatchObject({ route: expect.stringMatching(/reply under the post or send a chat message to u\/quiet/) });
    expect(out.text).toMatch(/Of 3 buyers whose posts held no address, 1 publish one in their profile and 1 on their own website/);
  });

  it('takes the named countries in turn, so a count met early still spans each of them', async () => {
    const d = deps({ towns: async r => (r === 'UK' ? ['London, UK', 'Leeds, UK', 'York, UK'] : r === 'USA' ? ['Austin, USA', 'Boston, USA', 'Denver, USA'] : []) });
    await huntLeads({ target: 6, places: ['USA', 'UK'], kinds: ['shop=bakery'] }, d);
    const places = new Set(d.saved.map(l => String(l.fit).split(' in ')[1]));
    expect([...places].some(p => p.endsWith('USA'))).toBe(true);
    expect([...places].some(p => p.endsWith('UK'))).toBe(true);
  });

  const ask = (n: number, over: Record<string, unknown> = {}) => ({ source: 'reddit', title: `Need a web developer ${n}`, text: `Looking for someone, job ${n}`, url: `https://reddit.com/r/x/${n}`, author: `u${n}`, posted: new Date().toISOString().slice(0, 10), ...over });

  it('never lets buyers without an e-mail fill the count: they are kept apart as pending, with their link and route', async () => {
    const d = deps({ posts: async () => [...Array.from({ length: 30 }, (_, i) => ask(i)), ask(99, { text: 'Write to me: real@buyer.test' })] });
    const out = await huntLeads({ target: 5, queries: ['need a web developer'] }, d);
    expect(out.text).toMatch(/1 of 5 new leads with a published e-mail saved, 4 short/);
    expect(out.text).toMatch(/Pending, not counted: 30 more buyers/);
    const pending = d.saved.filter(l => (l.tags as string[] | undefined)?.includes('pending'));
    expect(pending).toHaveLength(30);
    expect(pending.every(l => !l.email && l.url && l.route)).toBe(true);
  });

  it('counts them when the person asked for no e-mail', async () => {
    const d = deps({ posts: async () => Array.from({ length: 5 }, (_, i) => ask(i)) });
    expect((await huntLeads({ target: 5, queries: ['need a web developer'], needEmail: false }, d)).text).toMatch(/Done: 5 new leads saved/);
  });

  it('keeps going in rounds with new phrasings and communities until the count is met', async () => {
    const asks: Array<{ queries: string[]; communities?: string[] }> = [];
    let n = 0;
    const d = deps({
      posts: async a => { asks.push(a); return [ask(++n, { source: `forum f${n}.test`, text: `mail me b${n}@buyer${n}.test` })]; },
      widen: async s => ({ queries: [`phrase ${s.queries.length}`], communities: [`https://f${asks.length}.test`] }),
    });
    const out = await huntLeads({ target: 6, queries: ['first words'] }, d);
    expect(out.text).toMatch(/Done: 6 new leads/);
    expect(asks.length).toBeGreaterThanOrEqual(6);
    expect(asks[1]).toMatchObject({ queries: ['phrase 1'], communities: ['https://f1.test'] });
  });

  it('ends and says how many are missing when the routes give nothing that counts, instead of going on for ever', async () => {
    let n = 0;
    const d = deps({ posts: async () => [ask(++n)], widen: async () => ({ queries: [`again ${n}`], communities: [] }) });
    const out = await huntLeads({ target: 50, queries: ['x y'] }, d);
    expect(out.text).toMatch(/0 of 50 .* 50 short/);
    expect(n).toBeLessThan(8);
  });

  it('does not count businesses on the map when the person wants people who asked, unless told to', async () => {
    const d = deps({ posts: async () => [] });
    await huntLeads({ target: 3, queries: ['need a website'], places: ['Leeds, UK'], kinds: ['shop=bakery'] }, d);
    expect(d.saved).toHaveLength(0);
    await huntLeads({ target: 3, queries: ['need a website'], places: ['Leeds, UK'], kinds: ['shop=bakery'], onlyAsking: false }, d);
    expect(d.saved).toHaveLength(3);
  });

  it('counts only posts with a date inside the window the person named', async () => {
    const old = new Date(Date.now() - 9 * 86_400_000).toISOString().slice(0, 10);
    const d = deps({ request: 'clients from the last 6 days', posts: async () => [ask(1, { text: 'a@one.test', posted: undefined }), ask(2, { text: 'b@two.test', posted: old }), ask(3, { text: 'c@three.test' })] });
    const out = await huntLeads({ target: 5, queries: ['need help'] }, d);
    const waits = (l: Record<string, unknown>) => ((l.tags as string[] | undefined) ?? []).includes('pending');
    expect(d.saved.filter(l => l.email && !waits(l)).map(l => l.email)).toEqual(['c@three.test']);
    // The undated buyer's address is kept with them, outside the count.
    expect(d.saved.filter(waits).map(l => l.email)).toEqual(['a@one.test']);
    expect(out.text).toMatch(/older than the days asked for/);
    expect(out.text).toMatch(/shows no date/);
  });

  it('writes what the lead book keeps: the date, the page the address was read on and how sure it is', async () => {
    let book: Lead[] = [];
    const store: LeadStore = { get: async () => book, set: async l => void (book = l) };
    const d = deps({
      posts: async () => [ask(1)],
      authors: async () => new Map([['reddit:u1', { profile: 'https://www.reddit.com/user/u1', emails: ['me@u1.test'], sites: [] }]]),
      save: async leads => Number((await manageLeads({ action: 'save', leads }, store)).text.match(/· (\d+) added/)?.[1] ?? 0),
    });
    await huntLeads({ target: 1, queries: ['need a developer'] }, d);
    expect(book[0]).toMatchObject({ email: 'me@u1.test', emailSource: 'https://www.reddit.com/user/u1', emailVerification: 'published_in_author_profile', publishedAt: new Date().toISOString().slice(0, 10), route: 'email' });
  });

  it('reads the site a buyer names as their own only when the post really holds it', async () => {
    const asked: string[] = [];
    const judged = (site: string) => ({ intent: 90, kind: 'asks_for_service' as const, reason: '', site });
    const d = deps({ posts: async () => [ask(1, { text: 'our shop bobshop-2.test needs work', judged: judged('bobshop-2.test') }), ask(2, { judged: judged('invented.test') })], contacts: async sites => { asked.push(...sites); return sites.map(s => ({ entry: s, site: s, emails: ['hello@bobshop-2.test'], phones: [], read: [s] })); } });
    await huntLeads({ target: 2, queries: ['need work'] }, d);
    expect(asked).toEqual(['https://bobshop-2.test']);
  });

  it("searches the open web in the person's browser every round, with the plan made for this business and what earlier hunts learned", async () => {
    const webs: string[][] = [];
    const states: Array<{ past?: string[] }> = [];
    let n = 0;
    const d = deps({
      posts: async () => [],
      web: async a => { webs.push(a.queries); return [ask(++n, { source: 'linkedin.com', text: `mail w${n}@web${n}.test` })]; },
      widen: async s => { states.push(s); return { queries: [`p${states.length}`], communities: [], web: [`site:linkedin.com/posts "ads ${states.length}"`] }; },
      places: { best: async () => [], past: async () => ['linkedin.com 12/5'], add: async () => undefined },
    });
    const out = await huntLeads({ target: 3, queries: ['need ads help'] }, d);
    expect(out.text).toMatch(/Done: 3 new leads/);
    expect(webs[0]).toEqual(['site:linkedin.com/posts "ads 1"']);
    expect(webs[1]).toEqual(['p1']);
    expect(webs[2]).toEqual(['site:linkedin.com/posts "ads 2"']);
    expect(states[0]!.past).toEqual(['linkedin.com 12/5']);
  });

  it('looks up the buyers whose post and profile show no address, and counts those it finds', async () => {
    const d = deps({ posts: async () => [ask(1, { text: 'We run a bakery and need ads help' }), ask(2, { text: 'someone help with ads' })], lookUp: async list => new Map([[list[0]!.key, { email: 'jo@bakery.co.uk', from: 'https://bakery.co.uk/contact', site: 'https://bakery.co.uk' }]]) });
    const out = await huntLeads({ target: 5, queries: ['need ads help'] }, d);
    expect(out.text).toMatch(/2 more were looked up on the web by who they are: 1 have a published address/);
  });

  it('fills the count with direct buyers first, and with marketplace projects only for what is missing', async () => {
    const project = (n: number) => ask(n, { source: 'freelancer', judged: { intent: 95, kind: 'marketplace_project', reason: 'a project' } });
    const posts = async () => [...Array.from({ length: 20 }, (_, i) => project(100 + i)), ask(1), ask(2)];
    const accept = ['asks_for_service', 'marketplace_project'];
    const d = deps({ posts });
    const out = await huntLeads({ target: 5, queries: ['need a web developer'], needEmail: false, accept }, d);
    expect(d.saved.map(l => l.source)).toEqual(['reddit', 'reddit', 'freelancer', 'freelancer', 'freelancer']);
    expect(out.text).toMatch(/3 are marketplace projects, used only to fill/);
    const named = deps({ posts });
    await huntLeads({ target: 5, queries: ['need a web developer'], needEmail: false, accept, sources: ['freelancer'] }, named);
    expect(named.saved[0]!.source).toBe('freelancer');
  });

  it('reads the sites\' own pages named for the request, and says by name which need an account', async () => {
    const pages: string[][] = [];
    const d = deps({
      posts: async () => [],
      widen: async s => ({ queries: [], communities: [], pages: s.pages?.length ? [] : ['https://net.test/search?q=x', 'https://club.test/new'] }),
      pages: async (q, _seen, stats) => { pages.push(q.pages); stats.opened += 2; stats.signIn.add('club.test'); return [ask(1, { replies: 2 }), ask(2, { replies: 40 })]; },
    });
    const out = await huntLeads({ target: 5, queries: ['need help'], needEmail: false, maxReplies: 5 }, d);
    expect(pages).toEqual([['https://net.test/search?q=x', 'https://club.test/new']]);
    expect(out.text).toMatch(/Sign-in needed: club\.test\..*ask the person now.*up to the password; they type the password/s);
    expect(out.text).toMatch(/1 of 5 new leads/);
    expect(d.saved.find(l => (l.tags as string[] | undefined)?.includes('pending'))).toMatchObject({ note: 'already has more than 5 replies or bids' });
  });

  it('stays longer with places that give buyers, even when none has shown an address yet', async () => {
    let round = 0;
    const found = await huntLeads({ target: 1, queries: ['need help'], offer: 'ads', needEmail: true }, deps({
      posts: async () => [],
      widen: async () => ({ queries: [`phrase ${++round}`], communities: [], pages: round <= 5 ? [`https://s${round}.test/new`] : [] }),
      pages: async q => q.pages.map(p => ({ source: 's', title: 'need ads', text: p.includes('s5.') ? 'need ads, zoe@shop.test' : 'need ads', url: `${p}/1`, author: p, posted: new Date().toISOString().slice(0, 10), judged: { kind: 'explicit_request', intent: 9 } }) as never),
    }));
    expect(found.text).toMatch(/1 new lead|1 of 1/);
  });

  it('goes on where a hunt that was cut short had stopped, and starts afresh for another offer', async () => {
    let kept: HuntMemory | undefined;
    const memory = { get: async () => kept, set: async (m: HuntMemory) => void (kept = m) };
    const opened: string[] = [];
    const run = (offer: string) => huntLeads({ target: 9, queries: ['need help'], offer, needEmail: false }, deps({
      memory, posts: async () => [],
      widen: async s => ({ queries: [], communities: [], pages: ['https://a.test/new', 'https://b.test/new'].filter(p => !s.pages?.includes(p)) }),
      pages: async (q, seen, stats) => { for (const p of q.pages) if (!seen.has(p)) { opened.push(p); if (!p.includes('b.test') || opened.length > 2) { stats.handled.push(p); seen.add(p); } } return []; },
    }));
    await run('Google Ads management for local shops');
    expect(opened).toEqual(['https://a.test/new', 'https://b.test/new']);
    const again = await run('managing Google Ads for local shops');
    expect(opened).toEqual(['https://a.test/new', 'https://b.test/new', 'https://b.test/new']);
    expect(again.text).toMatch(/went on from the hunt already under way/);
    await run('wedding photography');
    expect(opened).toHaveLength(5);
  });

  it('reaches people who asked for nothing from pages that list them, and never calls them buyers who asked', async () => {
    let round = 0;
    const d = deps({
      widen: async s => { expect(s.people).toBe('marketing directors in Leeds'); return { queries: [], communities: [], pages: round++ ? [] : ['https://net.test/people?q=x'] }; },
      pages: async () => [{ ...ask(1), judged: undefined, cold: true, posted: undefined }],
    });
    const out = await huntLeads({ target: 3, people: 'marketing directors in Leeds', needEmail: false }, d);
    expect(out.isError).toBe(false);
    expect(d.saved).toMatchObject([{ intent: 'weak_inferred' }]);
  });

  it('saves nothing after the person stopped', async () => {
    const stop = new AbortController();
    const d = deps({ signal: stop.signal, posts: async () => { stop.abort(); return [ask(1), ask(2)]; } });
    await huntLeads({ target: 5, queries: ['need a web developer'] }, d);
    expect(d.saved).toEqual([]);
  });

  it('still reports within seconds of Stop when a page never answers', async () => {
    const stop = new AbortController();
    const d = deps({ signal: stop.signal, posts: () => new Promise(() => undefined) });
    setTimeout(() => stop.abort(), 20);
    const began = Date.now();
    const out = await huntLeads({ target: 5, queries: ['need a web developer'] }, d);
    expect(out.text).toMatch(/Stopped: 0 of 5/);
    expect(Date.now() - began).toBeLessThan(4_500);
  });
});
