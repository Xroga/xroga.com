import { describe, expect, it } from 'vitest';
import { contactLinks, contactPagesFrom, findContacts, receivesMail, siteAddress } from '../contacts';
import type { LayerPort } from '../ports';

const pages: Record<string, { data: string; markdown: string }> = {
  'https://shop.test/': { data: '«Shop»\nBuilt with: Shopify\nSocial profiles:\n  instagram: https://instagram.com/shop', markdown: '[Contact us](https://shop.test/pages/contact) [Other](https://elsewhere.test/contact) [Home](https://shop.test/)' },
  'https://shop.test/pages/contact': { data: 'Email addresses: Hello@shop.test, x@nomail.test\nPhone numbers: +1 555 0100', markdown: '' },
};

function layer(log: string[]): LayerPort {
  const open = new Map<number, string>();
  let next = 1;
  return {
    call: async (tool: string, args: Record<string, unknown>) => {
      if (tool === 'tabs' && args.action === 'open') {
        const url = String(args.url);
        log.push(url);
        open.set(++next, url);
        return { ok: true, text: 'opened', data: { opened: next } };
      }
      if (tool === 'read') {
        const page = pages[open.get(Number(args.tabId))!];
        return page ? { ok: true, text: args.format === 'data' ? page.data : page.markdown } : { ok: false, text: 'gone' };
      }
      return { ok: true, text: '' };
    },
    tabs: async () => ({ tabs: [], activeTabId: null }),
    wrap: (text: string) => `<<<\n${text}\n>>>`,
  } as unknown as LayerPort;
}

describe('find_contacts', () => {
  it('reads the home and contact pages and says which domains take mail', async () => {
    const log: string[] = [];
    const out = await findContacts({ sites: ['shop.test', 'https://www.shop.test/', 'not an address'] }, {
      layer: layer(log), signal: new AbortController().signal, receivesMail: async d => d !== 'nomail.test', renderWaitMs: 0,
    });
    expect(log).toEqual(['https://shop.test/', 'https://shop.test/pages/contact']);
    expect(out.isError).toBe(false);
    expect(out.text).toContain('1 sites, 1 with an e-mail address');
    expect(out.text).toContain('emails: hello@shop.test (business mailbox, on its own domain), x@nomail.test (domain takes no mail)');
    expect(out.text).toContain('phones: +1 555 0100');
    expect(out.text).toContain('built with: Shopify');
    expect(out.text).toContain('https://instagram.com/shop');
    expect(out.text).toContain('Not addresses: not an address');
  });

  it('tries the www form once, then says the site cannot be reached', async () => {
    const log: string[] = [];
    const out = await findContacts({ sites: ['gone.test'] }, { layer: layer(log), signal: new AbortController().signal, renderWaitMs: 0 });
    expect(log).toEqual(['https://gone.test/', 'https://www.gone.test/']);
    expect(out.isError).toBe(true);
    expect(out.text).toContain('trying again will not help');
  });

  it('takes only addresses and same-site contact pages, and reads mail records', async () => {
    expect(siteAddress('localhost')).toBeNull();
    expect(siteAddress('javascript:alert(1).x')).toBeNull();
    expect(contactLinks('[About](https://a.test/about) [Kontakt](https://www.a.test/kontakt) [Blog](https://a.test/blog)', new URL('https://a.test/'))).toEqual([
      'https://www.a.test/kontakt', 'https://a.test/about',
    ]);
    const dns = (body: unknown) => receivesMail('a.test', new AbortController().signal, async () => new Response(JSON.stringify(body)));
    expect(await dns({ Status: 0, Answer: [{ type: 15, data: '10 mx.a.test.' }] })).toBe(true);
    expect(await dns({ Status: 0, Answer: [{ type: 15, data: '0 .' }] })).toBe(false);
    expect(await dns({ Status: 3 })).toBe(false);
    expect(await dns({ Status: 2 })).toBeUndefined();
  });

  it('picks contact and about pages from a sitemap, same site and allowed only', () => {
    const entries = ['https://a.test/about-us', 'https://a.test/blog/contact-tips/2024/x/y', 'https://other.test/contact', 'https://a.test/contact', 'https://a.test/private/contact', 'https://a.test/'].map(loc => ({ loc }));
    expect(contactPagesFrom(entries, new URL('https://a.test/'), path => !path.startsWith('/private'))).toEqual(['https://a.test/contact', 'https://a.test/about-us']);
  });
});

describe('emailKind', () => {
  it('tells a shared business mailbox from a named one, and an own domain from another', async () => {
    const { emailKind } = await import('../contacts');
    expect(emailKind('info@ivory.co.uk', 'ivory.co.uk')).toBe('business mailbox, on its own domain');
    expect(emailKind('jane.smith@ivory.co.uk', 'ivory.co.uk')).toBe('named mailbox, on its own domain');
    expect(emailKind('ivory@gmail.com', 'ivory.co.uk')).toBe('named mailbox, other domain');
    expect(emailKind('sales@mail.ivory.co.uk', 'ivory.co.uk')).toBe('business mailbox, on its own domain');
  });
});

describe('one dead site in a batch', () => {
  const good = (host: string) => ({ url: `https://${host}/`, html: `<title>${host}</title><p>${'We make things for people. '.repeat(20)}</p><a href="mailto:info@${host}">mail</a>` });
  it('does not hold the others: it is asked under both names together and tried in a tab once', async () => {
    const log: string[] = [];
    const base = layer(log);
    const dead = { ...base, call: async (tool: string, args: Record<string, unknown>) => (tool === 'read' ? { ok: true, text: 'site=chromewebdata>>> ERR_CONNECTION_TIMED_OUT' } : base.call(tool as never, args)) } as unknown as LayerPort;
    const asked: string[] = [];
    const started = Date.now();
    const r = await findContacts({ sites: ['one.com', 'two.com', 'dead.com'] }, {
      layer: dead, signal: new AbortController().signal, receivesMail: async () => true,
      fetchHtml: async address => {
        asked.push(address);
        const host = new URL(address).hostname;
        if (!host.endsWith('dead.com')) return good(host);
        await new Promise(done => setTimeout(done, 4_000));
        return null;
      },
    });
    expect(r.text).toContain('info@one.com');
    expect(r.text).toContain('info@two.com');
    expect(r.text).toContain('could not be reached');
    expect(asked.filter(a => a.includes('dead.com'))).toHaveLength(2);
    expect(log.filter(a => a.includes('dead.com'))).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(8_500);
  }, 15_000);
});
