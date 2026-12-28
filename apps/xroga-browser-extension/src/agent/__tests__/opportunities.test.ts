import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closeness, findOpportunities, plain, resetOpportunityCache } from '../opportunities';

const now = () => Date.parse('2026-12-17T00:00:00Z');
const answers: Record<string, unknown> = {
  'author_whoishiring': { hits: [{ objectID: '9', title: 'Ask HN: Freelancer? Seeking freelancer? (December 2026)' }] },
  'story_9': { hits: [{ objectID: '10', comment_text: 'SEEKING FREELANCER | web designer | mail hire&#x40;shop.example', author: 'anna', created_at: '2026-12-02T00:00:00Z' }] },
  'hn.algolia.com': { hits: [{ objectID: '1', title: 'Need a web designer', story_text: '<p>for my shop</p>', author: 'bo', created_at: '2026-12-10T00:00:00Z' }] },
  'remoteok.com': [{ legal: 'x' }, { position: 'Web Designer', company: 'Acme', url: 'https://remoteok.com/j/1', date: '2026-12-15T00:00:00Z', description: 'designer wanted' },
    { position: 'Accountant', company: 'B', url: 'https://remoteok.com/j/2', date: '2026-12-15T00:00:00Z', description: 'books' },
    { position: 'Web Designer', company: 'Old', url: 'https://remoteok.com/j/3', date: '2025-01-01T00:00:00Z', description: 'designer' }],
};
const fake = vi.fn(async (url: string) => {
  if (url.includes('bsky')) return new Response('{}', { status: 429 });
  const key = Object.keys(answers).find(k => url.includes(k));
  return new Response(JSON.stringify(key ? answers[key] : {}), { status: 200 });
});
const run = (input: unknown, extra: object = {}) =>
  findOpportunities(input, { signal: new AbortController().signal, fetch: fake as never, wrap: t => `<<<\n${t}\n>>>`, now, ...extra });

describe('find_opportunities', () => {
  beforeEach(() => {
    resetOpportunityCache();
    fake.mockClear();
  });

  it('searches sources together, keeps what matches and is recent, and names what could not be read', async () => {
    const out = await run({ queries: ['web designer'], sources: ['hackernews', 'hn_freelance', 'remoteok', 'bluesky'] });
    expect(out.isError).toBe(false);
    expect(out.text).toContain('3 found');
    expect(out.text).toContain('not read: bluesky (asked us to slow down (429))');
    expect(out.text).toContain('emails: hire@shop.example');
    expect(out.text).toContain('https://news.ycombinator.com/item?id=10');
    expect(out.text).not.toContain('Accountant');
    expect(out.text).not.toContain('/j/3');
    expect(out.text.indexOf('/j/1')).toBeLessThan(out.text.indexOf('item?id=10'));
  });

  it('with withEmail keeps only posts that hold an address, and brief leaves out the excerpts', async () => {
    const out = await run({ queries: ['web designer'], sources: ['hackernews', 'hn_freelance', 'remoteok'], withEmail: true, brief: true });
    expect(out.text).toContain('1 found');
    expect(out.text).toContain('emails: hire@shop.example');
    expect(out.text).not.toContain('/j/1');
    expect(out.text).not.toContain('SEEKING FREELANCER |');
    expect(out.text).toContain('find_contacts');
  });

  it('reads a whole list once for several queries and respects blocked sites', async () => {
    await run({ queries: ['web designer', 'accountant'], sources: ['remoteok'] });
    expect(fake).toHaveBeenCalledTimes(1);
    resetOpportunityCache();
    const blocked = await run({ queries: ['web designer'], sources: ['remoteok'] }, { allowed: () => false });
    expect(blocked.text).toContain('blocked in Settings');
    expect(blocked.isError).toBe(true);
  });

  it('mixes sources and leaves out what was already shown', async () => {
    const shown = new Set<string>();
    const first = await run({ queries: ['web designer'], sources: ['remoteok', 'hn_freelance'] }, { shown });
    expect(first.text).toContain('/j/1');
    const again = await run({ queries: ['web designer'], sources: ['remoteok', 'hn_freelance', 'hackernews'] }, { shown });
    expect(again.text).toContain('2 already shown earlier, left out');
    expect(again.text).not.toContain('/j/1');
    expect(again.text).toContain('item?id=1');
  });

  it('reads Freelancer.com projects with their budget', async () => {
    answers['freelancer.com/api'] = { result: { projects: [{ title: 'Shop website', seo_url: 'php/shop', time_submitted: Date.parse('2026-12-16T00:00:00Z') / 1000, budget: { minimum: 250, maximum: 750 }, currency: { code: 'USD' }, type: 'fixed', description: 'Build it' }] } };
    const out = await run({ queries: ['website'], sources: ['freelancer'] });
    expect(out.text).toContain('https://www.freelancer.com/projects/php/shop');
    expect(out.text).toContain('Budget 250-750 USD fixed. Build it');
  });

  it('reads places that hold one kind only (marketplaces, job boards, tenders) when the call accepts that kind or names the place', async () => {
    answers['freelancer.com/api'] = { result: { projects: [{ title: 'Shop website', seo_url: 'php/shop', time_submitted: Date.parse('2026-12-16T00:00:00Z') / 1000, description: 'Build it' }] } };
    const direct = (await run({ queries: ['website'] })).text;
    expect(direct).not.toContain('freelancer.com/projects');
    expect(direct).toContain('marketplace_project: freelancer');
    resetOpportunityCache();
    expect((await run({ queries: ['website'], accept: ['asks_for_service', 'marketplace_project'] })).text).toContain('freelancer.com/projects');
    resetOpportunityCache();
    expect((await run({ queries: ['website'], sources: ['freelancer'] })).text).toContain('freelancer.com/projects');
  });

  it('counts words near each other, and a rare word for more than a common one', () => {
    expect(closeness('', 'We need a web designer for our shop', 'need a web designer').score).toBe(1);
    expect(closeness('', `need ${'x '.repeat(200)} web ${'y '.repeat(200)} designer`, 'need a web designer').score).toBeLessThan(0.6);
    expect(closeness('Premium food packaging', 'for a drink product', 'need a web designer').score).toBe(0);
    const weight = (w: string) => (w.startsWith('desig') ? 4 : 1);
    expect(closeness('', 'we need this built', 'need designer', weight).score).toBeLessThan(closeness('', 'a designer please', 'need designer', weight).score);
  });

  it('shows clients’ own projects first and keeps a result short', async () => {
    const post = (i: number) => ({ posted: '', title: `Website design project ${i}`, seo_url: `php/p${i}`, time_submitted: Date.parse('2026-12-10T00:00:00Z') / 1000, description: `website design for shop ${i} ${'long words '.repeat(100)}` });
    answers['freelancer.com/api'] = { result: { projects: Array.from({ length: 30 }, (_, i) => post(i)) } };
    answers['hn.algolia.com'] = { hits: Array.from({ length: 60 }, (_, i) => ({ objectID: `h${i}`, title: `Website design news ${i}`, story_text: `website design ${'other words '.repeat(100)}`, author: `a${i}`, created_at: '2026-12-16T00:00:00Z' })) };
    const out = await run({ queries: ['website design'], sources: ['hackernews', 'freelancer'], perSource: 100 });
    // Client-posted projects lead each round, but a busy source no longer fills the whole result: every source that answered is seen.
    const order = [...out.text.matchAll(/\[(freelancer|hackernews)/g)].map(m => m[1]);
    expect(order[0]).toBe('freelancer');
    expect(order.slice(0, 4)).toContain('hackernews');
    const fl = order.filter(s => s === 'freelancer').length;
    expect(fl).toBeGreaterThanOrEqual(5);
    expect(fl).toBeLessThan(order.length);
    expect(out.text.length).toBeLessThan(26_000);
    expect(out.text).toMatch(/\d+ shown/);
    answers['hn.algolia.com'] = { hits: [{ objectID: '1', title: 'Need a web designer', story_text: '<p>for my shop</p>', author: 'bo', created_at: '2026-12-10T00:00:00Z' }] };
  });

  it('reads UK tenders with the buyer\'s own e-mail and EU tenders through a POSTed search', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const tenders = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('contractsfinder')) {
        return new Response(JSON.stringify({ releases: [
          { id: '742a758d-dbc8-423f-956f-4ab9b1db8f84-1', date: '2026-12-10T00:00:00Z', buyer: { id: 'GB-1', name: 'Town Council' }, tender: { title: 'New website for the council', description: 'Design and build a website', value: { amount: 20000, currency: 'GBP' } }, parties: [{ id: 'GB-1', contactPoint: { email: 'procurement@town.gov.uk' } }] },
          { id: 'aaaaaaaa-dbc8-423f-956f-4ab9b1db8f84-2', date: '2026-12-10T00:00:00Z', buyer: { id: 'GB-2', name: 'Other' }, tender: { title: 'Street furniture', description: 'Benches' }, parties: [] },
        ] }));
      }
      return new Response(JSON.stringify({ notices: [{ 'publication-number': '1-2026', 'publication-date': '2026-12-12+01:00', 'title-proc': { eng: 'Website redesign services' }, 'buyer-name': { deu: ['Stadt Köln'] } }] }));
    });
    const out = await run({ queries: ['website design'], sources: ['uktenders', 'eutenders'] }, { fetch: tenders as never });
    expect(out.text).toContain('procurement@town.gov.uk');
    expect(out.text).toContain('https://www.contractsfinder.service.gov.uk/Notice/742a758d-dbc8-423f-956f-4ab9b1db8f84');
    expect(out.text).not.toContain('Street furniture');
    expect(out.text).toContain('https://ted.europa.eu/en/notice/-/detail/1-2026');
    expect(out.text).toContain('Stadt Köln');
    const ted = calls.find(c => c.url.includes('ted.europa.eu'));
    expect(ted?.init?.method).toBe('POST');
    expect(JSON.parse(String(ted?.init?.body)).query).toContain('FT~(website design)');
    expect(calls.find(c => c.url.includes('contractsfinder'))?.init?.method).toBeUndefined();
  });

  it('needs a query and reads HTML as text', async () => {
    expect((await run({ queries: [] })).isError).toBe(true);
    expect(plain('<a>R&amp;D</a>&#39;s')).toBe("R&D 's");
  });

  it('shows the e-mail an author published in their profile for a post that holds none, and lets withEmail keep it', async () => {
    const authors = vi.fn(async (posts: Array<{ source: string; author?: string }>) =>
      new Map(posts.filter(p => p.author === 'bo').map(p => [`${p.source}:bo`, { profile: 'https://news.ycombinator.com/user?id=bo', emails: ['bo@shop.example'], sites: [] }])));
    const out = await run({ queries: ['web designer'], sources: ['hackernews'], withEmail: true }, { authors });
    expect(authors).toHaveBeenCalled();
    expect(out.text).toContain("bo@shop.example (published in the author's profile https://news.ycombinator.com/user?id=bo)");
  });
});

describe('a site that refuses and shows a human check', () => {
  it('is tried in a tab once, not once per search', async () => {
    resetOpportunityCache();
    let tabs = 0;
    const input = { queries: ['need a website', 'need an app', 'need a shop'], sources: ['reddit'] };
    await findOpportunities(input, {
      signal: new AbortController().signal,
      fetch: (async () => new Response('', { status: 403 })) as never,
      wrap: t => t,
      inTab: async () => { tabs++; return null; },
    });
    expect(tabs).toBe(1);
  });
});
