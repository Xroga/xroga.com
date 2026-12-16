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
    expect(out.text).toContain('not read: bluesky (asked us to slow down)');
    expect(out.text).toContain('emails: hire@shop.example');
    expect(out.text).toContain('https://news.ycombinator.com/item?id=10');
    expect(out.text).not.toContain('Accountant');
    expect(out.text).not.toContain('/j/3');
    expect(out.text.indexOf('/j/1')).toBeLessThan(out.text.indexOf('item?id=10'));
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

  it('counts a post only when the words of the query are near each other', () => {
    expect(closeness('We need a web designer for our shop', 'need a web designer').score).toBe(1);
    expect(closeness(`need ${'x '.repeat(200)} web ${'y '.repeat(200)} designer`, 'need a web designer').score).toBeLessThan(0.6);
    expect(closeness('Premium food packaging design', 'need a web designer').score).toBe(0);
  });

  it('needs a query and reads HTML as text', async () => {
    expect((await run({ queries: [] })).isError).toBe(true);
    expect(plain('<a>R&amp;D</a>&#39;s')).toBe("R&D 's");
  });
});
