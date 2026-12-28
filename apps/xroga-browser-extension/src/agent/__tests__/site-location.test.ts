import { describe, expect, it } from 'vitest';
import { mailtoAddresses } from '../mail-links';
import { allowedByRobots, parseRobots, parseSitemap, robotsRule, ruleFits } from '../site-map';
import { countryCode, countryFor, pacScript, parseServer, pickExit, regionWall, runSiteLocation, siteOfInput, withLocation, type Exit, type LocationPort, type Route } from '../site-location';

const exit = (id: string, country: string, ms?: number, seen = country): Exit => ({ id, country, scheme: 'http', host: `${id}.example`, port: 8080, ...(ms ? { tested: { at: 1, country: seen, ms } } : {}) });
const pac = (script: string) => new Function(`${script};return FindProxyForURL;`)() as (url: string, host: string) => string;

describe('switching the country of a site', () => {
  it('reads servers the way services write them', () => {
    expect(parseServer('us1.vpn.example:8080:ann:p%40ss')).toEqual({ scheme: 'http', host: 'us1.vpn.example', port: 8080, username: 'ann', password: 'p%40ss' });
    expect(parseServer('https://ann:p%40ss@us1.vpn.example:443')).toEqual({ scheme: 'https', host: 'us1.vpn.example', port: 443, username: 'ann', password: 'p@ss' });
    expect(parseServer('socks5://10.0.0.1:1080')).toEqual({ scheme: 'socks5', host: '10.0.0.1', port: 1080 });
    expect(parseServer('socks5://a:b@10.0.0.1:1080')).toHaveProperty('error');
    for (const bad of ['', 'host', 'host:99999', 'a b:80', "x';alert(1)//:80"]) expect(parseServer(bad)).toHaveProperty('error');
  });
  it('reads countries by code and by name', () => {
    expect(['US', 'usa', 'United States', 'UK', 'germany', 'nowhere', 'XQ'].map(countryCode)).toEqual(['US', 'US', 'US', 'GB', 'DE', null, null]);
  });
  it('sends only the switched site and its parts to the server, with no way around it', () => {
    const f = pac(pacScript([{ site: 'shop.com', exit: exit('us', 'US') }]));
    expect([f('', 'shop.com'), f('', 'WWW.Shop.com'), f('', 'notshop.com'), f('', 'shop.com.evil.test'), f('', 'constructor')]).toEqual(['PROXY us.example:8080', 'PROXY us.example:8080', 'DIRECT', 'DIRECT', 'DIRECT']);
    expect(pacScript([{ site: "a';x()", exit: exit('us', 'US') }])).not.toContain('x()');
    expect(siteOfInput('https://www.shop.co.uk/a')).toBe('shop.co.uk');
  });
  it('keeps the server in use unless another is clearly faster, and never one seen in another country', () => {
    const list = [exit('a', 'US', 200), exit('b', 'US', 190), exit('c', 'US', 50, 'DE')];
    expect(pickExit(list, 'US', 'a')?.id).toBe('a');
    expect(pickExit([...list, exit('d', 'US', 90)], 'US', 'a')?.id).toBe('d');
    expect(pickExit(list, 'DE')).toBeUndefined();
  });
  it('knows a page closed to a country from one that only mentions it', () => {
    for (const text of ['Sorry, this content is not available in your country.', 'The Amazon CloudFront distribution is configured to block access from your country.', 'This service is only available in the United States', 'Our shop is only available to customers in the UK.', 'opened · http 451 (x)']) expect(regionWall({ text })).toBeTruthy();
    for (const text of ['This feature is only available in the app.', 'Available in many countries', 'Sign in to go on', `${'An article. '.repeat(500)} not available in your country`]) expect(regionWall({ text })).toBeNull();
  });
  it('refuses a site that asked for a person, and says what is missing when nothing is saved', async () => {
    const used: string[] = [];
    const port = (exits: Exit[]): LocationPort => ({ exits: async () => exits, routes: async () => [] as Route[], use: async (s, c) => { used.push(`${s} ${c}`); return { ok: true, ms: 40 }; }, stop: async () => true });
    const go = (args: Record<string, unknown>, exits: Exit[], bot = false) => runSiteLocation(args, port(exits), () => bot);
    expect((await go({ action: 'use', site: 'x.com', country: 'US' }, [exit('a', 'US')], true)).isError).toBe(true);
    expect((await go({ action: 'use', site: 'x.com', country: 'US' }, [])).text).toContain('Settings > Permissions > Locations');
    expect((await go({ action: 'use', site: 'x.com', country: 'DE' }, [exit('a', 'US')])).text).toContain('Saved: United States');
    expect(used).toEqual([]);
    const ok = await go({ action: 'use', site: 'https://www.x.com/p', country: 'usa' }, [{ ...exit('a', 'US'), username: 'ann', password: 'secret' }]);
    expect(ok.isError).toBe(false);
    expect(used).toEqual(['x.com US']);
    expect(ok.text + (await go({ action: 'list' }, [{ ...exit('a', 'US'), password: 'secret' }])).text).not.toContain('secret');
  });
});

describe('pages a hunt or a worker reads by itself', () => {
  const closed = 'This service is not available in your country.';
  const world = (saved: string[], walled = closed) => {
    const calls: string[] = [];
    const routes: Route[] = [];
    let id = 0;
    const layer = {
      call: async (name: string, a: Record<string, unknown>) => {
        calls.push(`${name}${a.action ? ` ${String(a.action)}` : ''}`);
        if (name === 'tabs' && a.action === 'open') return { ok: true, text: '', data: { opened: ++id } };
        return { ok: true, text: name === 'read' ? (routes.length ? 'The price is 42 dollars.' : walled) : '' };
      },
      tabs: async () => ({ tabs: [], activeTabId: 0 }),
    };
    const port = { exits: async () => saved.map(country => ({ country })), routes: async () => routes, use: async (site: string, country: string) => { routes.push({ site, country }); return { ok: true }; }, stop: async () => true } as unknown as LocationPort;
    const read = async (reader: boolean, bot = false) => {
      const l = withLocation(layer as never, port, () => bot);
      const tabId = ((await l.call('tabs', { action: 'open', url: 'https://shop.example/a', ...(reader ? { reader } : {}) })).data as { opened: number }).opened;
      return (await l.call('read', { tabId, format: 'markdown' })).text;
    };
    return { calls, routes, read };
  };
  it('are opened again from the saved country and read there', async () => {
    const w = world(['US']);
    expect(await w.read(true)).toContain('42 dollars');
    expect(w.routes).toEqual([{ site: 'shop.example', country: 'US' }]);
    expect(await w.read(true)).toContain('42 dollars');
    expect(w.calls.filter(c => c === 'navigate')).toHaveLength(1);
  });
  it('stay as they are for a bot check, the person\'s own tab, or no fitting country', async () => {
    expect(await world(['US']).read(true, true)).toBe(closed);
    expect(await world(['US']).read(false)).toBe(closed);
    expect(await world([]).read(true)).toBe(closed);
    expect(await world(['DE']).read(true, false)).toContain('42 dollars');
    expect(await world(['DE'], 'Only available in the United States.').read(true)).toContain('Only available');
  });
  it('take the country the notice names, and leave a real choice to the model', () => {
    expect(countryFor('only available in the united states', ['DE', 'US'])).toBe('US');
    expect(countryFor('only available to users in the uk', ['GB', 'US'])).toBe('GB');
    expect(countryFor('not available in your country', ['DE', 'US'])).toBeUndefined();
    expect(countryFor('not available in your country', ['DE'])).toBe('DE');
  });
});

describe('robots.txt, sitemaps and mail links', () => {
  const robots = parseRobots('User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\nUser-agent: *\nDisallow: /caf%c3%a9\nDisallow: /*.pdf$\nAllow: /open/*.pdf$\nDisallow: /shop\nAllow: /shop\nSitemap: /map.xml\nuser-agent: gptbot\nAllow: /news', 'https://a.example');
  it('answers for one crawler, with the line that decides', () => {
    expect(robotsRule('/x', robots, 'GPTBot/1.0')).toMatchObject({ allow: false, line: 3 });
    expect(allowedByRobots('/news/1', robots, 'gptbot')).toBe(true);
    expect(allowedByRobots('/x', robots, 'Googlebot')).toBe(true);
    expect(robots.sitemaps).toEqual(['https://a.example/map.xml']);
  });
  it('compares paths as the standard asks', () => {
    expect(['/café', '/caf%C3%A9/x', '/a.pdf', '/a.pdf?x', '/open/a.pdf', '/shop'].map(p => allowedByRobots(p, robots))).toEqual([false, false, false, true, true, true]);
    expect([ruleFits('/a*b$', '/ab'), ruleFits('/ab*b$', '/ab'), ruleFits('/a$', '/a/'), ruleFits('/', '/z')]).toEqual([true, false, false, true]);
  });
  it('stays fast on a rule full of stars', () => {
    const began = Date.now();
    ruleFits(`/${'*a'.repeat(5_000)}$`, `/${'a'.repeat(50_000)}b`);
    expect(Date.now() - began).toBeLessThan(500);
  });
  it('reads a plain list as a sitemap', () => expect(parseSitemap('https://a.example/1\nnot one\nhttps://a.example/2\n').entries.map(e => e.loc)).toEqual(['https://a.example/1', 'https://a.example/2']));
  it('reads every address of a mail link, broken codes included', () => expect(mailtoAddresses('mailto:a%40x.com,b@y.org?subject=100%')).toEqual(['a@x.com', 'b@y.org']) ?? expect(mailtoAddresses('mailto:50%off@x.com')).toEqual(['50%off@x.com']));
});

describe('a closed page with nothing set up', () => {
  const closed = 'This service is not available in your country.';
  const html = `<title>Shop</title><main><p>${'The price is 42 dollars. '.repeat(12)}</p><a href="/b">Next</a></main>`;
  const setUp = (page: string | null, notice = closed, saved: string[] = []) => {
    const asked: string[] = [];
    const layer = {
      call: async (name: string, a: Record<string, unknown>) => (name === 'tabs' && a.action === 'open' ? { ok: true, text: '', data: { opened: 1 } } : { ok: true, text: name === 'read' ? notice : '' }),
      tabs: async () => ({ tabs: [], activeTabId: 0 }),
      wrap: (t: string) => `<<<${t}>>>`,
    };
    const port = { exits: async () => saved.map(country => ({ country })), routes: async () => [], use: async () => ({ ok: false as const, reason: 'down' }), stop: async () => false,
      away: async (url: string) => { asked.push(url); return page === null ? null : { country: 'US', url, html: page }; } };
    return { asked, port, read: async (bot = false) => {
      const l = withLocation(layer as never, port, () => bot);
      await l.call('tabs', { action: 'open', url: 'https://shop.example/a', reader: true });
      return (await l.call('read', { tabId: 1, format: 'markdown' })).text;
    } };
  };
  it('is read from the United States by itself, that page only, and says so', async () => {
    const w = setUp(html);
    const text = await w.read();
    expect(text).toContain('42 dollars');
    expect(text).toContain('United States');
    expect(text).toContain('nothing can be clicked');
    expect(w.asked).toEqual(['https://shop.example/a']);
  });
  it('is not claimed when the server is refused too, gets nothing, or the notice names another country', async () => {
    expect(await setUp(`<p>${closed}</p>`).read()).toBe(closed);
    expect(await setUp(null).read()).toBe(closed);
    const uk = setUp(html, 'Only available in the United Kingdom.');
    await uk.read();
    expect(uk.asked).toEqual([]);
  });
  it('is never a way around a bot check', async () => {
    const w = setUp(html);
    expect(await w.read(true)).toBe(closed);
    expect(w.asked).toEqual([]);
    expect((await runSiteLocation({ action: 'read', site: 'https://shop.example/a' }, w.port as never, () => true)).isError).toBe(true);
  });
  it('can be asked for: the US version of any public page', async () => {
    const r = await runSiteLocation({ action: 'read', site: 'https://shop.example/a' }, setUp(html).port as never, () => false);
    expect(r).toMatchObject({ isError: false });
    expect(r.text).toContain('42 dollars');
  });
});
