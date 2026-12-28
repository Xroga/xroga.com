import { describe, expect, it, vi } from 'vitest';
import { authorContact } from '../author-contacts';
import { contactsFor, type ContactDeps } from '../contacts';
import { readHtml } from '../contact-fast';
import { findAddresses, onlyAddress, parseMatches, parseQueries, type FinderDeps, type Seeker } from '../email-finder';
import { jsonOrTab } from '../subagents';

const buyer = (n: number, over: Partial<Seeker> = {}): Seeker => ({ key: `k${n}`, name: `owner${n}`, title: 'Need help with our ads', text: `We run Bakery${n} in Leeds`, url: `https://board.test/${n}`, ...over });
const deps = (over: Partial<FinderDeps> = {}): FinderDeps => ({
  signal: new AbortController().signal,
  say: async (system, prompt) => {
    const n = (prompt.match(/^\d+\. /gm) ?? []).length;
    return Array.from({ length: n }, (_, i) => (/search query/.test(system) ? `${i + 1}|"Bakery${/Bakery(\d+)/g.exec(prompt.split(/^\d+\. /m)[i + 1]!)?.[1]}" Leeds` : `${i + 1}|site=1`)).join('\n');
  },
  search: async qs => new Map(qs.map(q => [q, [{ title: q, url: `https://www.${/Bakery\d+/.exec(q)![0].toLowerCase()}.co.uk/menu` }]])),
  contacts: async sites => sites.map(s => ({ entry: s, site: s, emails: [`hello@${new URL(s).hostname.replace('www.', '')}`], phones: [], read: [s, `${s}/contact`], emailPages: { [`hello@${new URL(s).hostname.replace('www.', '')}`]: `${s}/contact` } })),
  page: async () => null,
  allowed: () => true,
  ...over,
});

describe('looking up who a buyer is', () => {
  it("finds the buyer's own site and the address on it, with the page it was read on", async () => {
    const found = await findAddresses([buyer(1), buyer(2)], deps());
    expect(found.get('k1')).toEqual({ email: 'hello@bakery1.co.uk', from: 'https://www.bakery1.co.uk/contact', site: 'https://www.bakery1.co.uk' });
    expect(found.get('k2')?.email).toBe('hello@bakery2.co.uk');
  });

  it('takes nobody when the post does not say who they are, or when no result is certainly theirs', async () => {
    const search = vi.fn(deps().search);
    expect((await findAddresses([buyer(1)], deps({ say: async () => '1|none', search }))).size).toBe(0);
    expect(search).not.toHaveBeenCalled();
    const contacts = vi.fn(deps().contacts);
    expect((await findAddresses([buyer(1)], deps({ say: async s => (/search query/.test(s) ? '1|Bakery1 Leeds' : '1|none'), contacts }))).size).toBe(0);
    expect(contacts).not.toHaveBeenCalled();
  });

  it('keeps the contact page of a site that shows a form and no address', async () => {
    const found = await findAddresses([buyer(1)], deps({ contacts: async s => s.map(e => ({ entry: e, site: e, emails: [], phones: [], read: [e, `${e}/contact`] })) }));
    expect(found.get('k1')).toEqual({ site: 'https://www.bakery1.co.uk', form: 'https://www.bakery1.co.uk/contact' });
  });

  it('works through a long list, and stops when the count is met or no engine answers', async () => {
    expect((await findAddresses(Array.from({ length: 100 }, (_, i) => buyer(i)), deps())).size).toBe(100);
    let done = 0;
    const some = await findAddresses(Array.from({ length: 200 }, (_, i) => buyer(i)), deps({ contacts: async s => { done += s.length; return deps().contacts(s); } }), () => done >= 30);
    expect(some.size).toBeLessThan(200);
    const search = vi.fn(async (qs: string[]) => new Map(qs.map(q => [q, []])));
    await findAddresses(Array.from({ length: 200 }, (_, i) => buyer(i)), deps({ search }));
    expect(search.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('reads one address from a page about the buyer, never one of several, nor the listing site’s own', () => {
    expect(onlyAddress('Bakery1, Leeds. jo@bakery1.co.uk. Help: support@yelp.com', 'https://www.yelp.com/biz/bakery1')).toBe('jo@bakery1.co.uk');
    expect(onlyAddress('a@one.co.uk and b@two.co.uk', 'https://list.test/x')).toBeUndefined();
  });

  it('reads the replies in the shapes a model writes', () => {
    expect([...parseQueries('1|"Acme" Leeds|acme contact\n2|none\nnoise\n**3|Beta shop**', 3)]).toEqual([[0, ['"Acme" Leeds', 'acme contact']], [2, ['Beta shop']]]);
    expect([...parseMatches('1|site=2|page=3\n2|none\n3|site=0', 3)]).toEqual([[0, { site: 1, page: 2 }]]);
  });
});

describe('addresses a page hides from a plain read', () => {
  const at = new URL('https://www.shop.co.uk/contact');
  it("reads the site's own address from page data and encoded attributes, and leaves other people's in scripts alone", () => {
    expect(readHtml('<script>window.data={"m":"hello\\u0040shop.co.uk","lib":"dev@library.io"}</script>', at).emails).toEqual(['hello@shop.co.uk']);
    expect(readHtml(`<span data-email="${btoa('jo@gmail.com')}"></span>`, at).emails).toEqual(['jo@gmail.com']);
  });

  const site = (pages: Record<string, string>, over: Partial<ContactDeps> = {}): ContactDeps => ({
    layer: { call: vi.fn(async () => ({ ok: false, text: '' })), tabs: async () => ({ tabs: [], activeTabId: null }) } as never,
    signal: new AbortController().signal,
    receivesMail: async () => true,
    fetchHtml: async url => { const html = pages[new URL(url).pathname]; return html ? { url, html: `<html><body>${html} ${'words '.repeat(80)}</body></html>` } : null; },
    ...over,
  });
  it('goes on to the legal pages when the contact page shows only a form', async () => {
    const [r] = await contactsFor(['https://shop.co.uk'], site({ '/': '<a href="/contact">Contact</a><a href="/privacy-policy">Privacy</a>', '/contact': '<form></form>', '/privacy-policy': 'Write to data@shop.co.uk' }));
    expect(r!.emails).toEqual(['data@shop.co.uk']);
    expect(r!.emailPages?.['data@shop.co.uk']).toBe('https://shop.co.uk/privacy-policy');
  });
  it('asks for the usual contact address when the menu is drawn by script', async () => {
    const [r] = await contactsFor(['https://shop.co.uk'], site({ '/': 'Welcome', '/contact': 'hello@shop.co.uk' }));
    expect(r!.emails).toEqual(['hello@shop.co.uk']);
  });
  it("reads the Facebook page the site links when the site shows no address", async () => {
    const call = vi.fn(async (tool: string, args: Record<string, unknown>) => (tool === 'read' ? { ok: true, text: 'Shop · Leeds · shop@gmail.com' } : { ok: true, text: '', data: { opened: 7 }, args }));
    const [r] = await contactsFor(['https://shop.co.uk'], site({ '/': '<a href="https://www.facebook.com/shopleeds">Facebook</a>' }, { layer: { call, tabs: async () => ({ tabs: [], activeTabId: null }) } as never }));
    expect(r!.emails).toEqual(['shop@gmail.com']);
    expect(r!.emailPages?.['shop@gmail.com']).toBe('https://www.facebook.com/shopleeds');
  });
});

describe('profiles a signed-out reader is refused', () => {
  it('reads an X profile as the person sees it', async () => {
    const c = await authorContact({ source: 'x.com', author: 'ana', url: 'https://x.com/ana/status/1' }, async () => ({}), undefined, async url => `Ana @ana\nBakery owner. ana@bakery.co.uk (${url})`);
    expect(c).toMatchObject({ profile: 'https://x.com/ana', emails: ['ana@bakery.co.uk'] });
  });
  it('reads public JSON in a tab after a refusal, and does not ask that site without one again', async () => {
    const call = vi.fn(async (tool: string) => (tool === 'read' ? { ok: true, text: '{"a":1}' } : { ok: true, text: '', data: { opened: 7 } }));
    const fetchIt = vi.fn(async () => { throw Object.assign(new Error('HTTP 403'), { status: 403 }); });
    const get = jsonOrTab({ call } as never, new AbortController().signal, fetchIt);
    expect(await get('https://www.reddit.com/user/a/about.json')).toEqual({ a: 1 });
    expect(await get('https://www.reddit.com/user/b/about.json')).toEqual({ a: 1 });
    expect(fetchIt).toHaveBeenCalledTimes(1);
  });
});
