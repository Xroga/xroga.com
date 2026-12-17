import { describe, expect, it, vi } from 'vitest';
import { fetchHtml, isPublicHost, readHtml } from '../contact-fast';
import { findContacts } from '../contacts';
import type { LayerPort } from '../ports';

const page = (body: string, head = '') => `<html><head><title>Ivory Dental</title>${head}</head><body>${body}</body></html>`;
const filler = 'We offer routine check-ups, whitening and family dentistry in the heart of the city. '.repeat(8);

describe('readHtml', () => {
  it('takes mailto, tel, visible and spelled-out addresses and drops picture names', () => {
    const f = readHtml(
      page(`<p>${filler}</p><a href="mailto:Hello@ivory.co.uk?subject=Hi">Mail</a><a href="tel:+44 113 496 0000">Call</a><p>sales [at] ivory [dot] co.uk</p><img src="logo@2x.png"> logo@2x.png`),
      new URL('https://ivory.co.uk/'),
    );
    expect(f.emails).toContain('hello@ivory.co.uk');
    expect(f.emails).toContain('sales@ivory.co.uk');
    expect(f.emails.some(e => e.includes('2x'))).toBe(false);
    expect(f.phones).toContain('+44 113 496 0000');
  });

  it('decodes Cloudflare protected addresses', () => {
    const k = 0x42;
    const hex = [...'info@ivory.co.uk'].map(c => (c.charCodeAt(0) ^ k).toString(16).padStart(2, '0')).join('');
    const f = readHtml(page(`<p>${filler}</p><a class="__cf_email__" data-cfemail="${k.toString(16)}${hex}">[email protected]</a>`), new URL('https://ivory.co.uk/'));
    expect(f.emails).toEqual(['info@ivory.co.uk']);
  });

  it('collects social profiles, technology and contact links', () => {
    const f = readHtml(
      page(`<p>${filler}</p><a href="https://www.facebook.com/ivorydental">f</a><a href="https://www.facebook.com/sharer/sharer.php?u=1">share</a><a href="/contact-us">Contact us</a>`, '<script src="/wp-content/themes/x.js"></script>'),
      new URL('https://ivory.co.uk/'),
    );
    expect(f.social).toEqual(['https://www.facebook.com/ivorydental']);
    expect(f.tech).toContain('WordPress');
    expect(f.links).toContain('[Contact us](https://ivory.co.uk/contact-us)');
  });

  it('reports a page drawn by script as having almost no text, and a bot check as a challenge', () => {
    expect(readHtml(page('<div id="root"></div><script>render()</script>'), new URL('https://a.co/')).textChars).toBeLessThan(50);
    const wall = readHtml('<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>', new URL('https://a.co/'));
    expect(wall.challenge).toBeTruthy();
  });
});

describe('isPublicHost', () => {
  it('refuses machine and network names', () => {
    for (const h of ['localhost', 'intranet', '192.168.1.5', 'printer.local', 'router.lan', '[::1]']) expect(isPublicHost(h)).toBe(false);
    expect(isPublicHost('ivory.co.uk')).toBe(true);
  });
});

describe('fetchHtml', () => {
  it('returns html pages and nothing else', async () => {
    const ok = vi.fn(async () => new Response('<html>x</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect((await fetchHtml('https://a.co/', new AbortController().signal, ok as unknown as typeof fetch))?.html).toBe('<html>x</html>');
    const pdf = vi.fn(async () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } }));
    expect(await fetchHtml('https://a.co/', new AbortController().signal, pdf as unknown as typeof fetch)).toBeNull();
    const down = vi.fn(async () => new Response('no', { status: 503 }));
    expect(await fetchHtml('https://a.co/', new AbortController().signal, down as unknown as typeof fetch)).toBeNull();
    const boom = vi.fn(async () => { throw new Error('reset'); });
    expect(await fetchHtml('https://a.co/', new AbortController().signal, boom as unknown as typeof fetch)).toBeNull();
  });
});

describe('find_contacts fast path', () => {
  const tabCalls: string[] = [];
  const layer = {
    tabs: async () => ({ activeTabId: 1 }),
    call: async (tool: string) => {
      tabCalls.push(tool);
      return { text: '', isError: false };
    },
    wrap: (t: string) => t,
  } as unknown as LayerPort;

  it('reads a site and its contact page without opening a tab', async () => {
    tabCalls.length = 0;
    const pages: Record<string, string> = {
      'https://ivory.co.uk/': page(`<p>${filler}</p><a href="/contact">Contact</a>`),
      'https://ivory.co.uk/contact': page(`<p>${filler}</p><a href="mailto:front@ivory.co.uk">mail</a>`),
    };
    const fetchHtmlDep = async (address: string) => (pages[address] ? { url: address, html: pages[address]! } : null);
    const out = await findContacts({ sites: ['ivory.co.uk'] }, { layer, signal: new AbortController().signal, receivesMail: async () => true, fetchHtml: fetchHtmlDep });
    expect(out.text).toContain('front@ivory.co.uk');
    expect(out.text).toContain('(direct)');
    expect(out.text).toContain('render true');
        expect(tabCalls).not.toContain('read');
  });

  it('falls back to a tab for a page drawn by script, and render forces tabs', async () => {
    tabCalls.length = 0;
    const fetchHtmlDep = vi.fn(async (address: string) => ({ url: address, html: page('<div id="root"></div><script>x()</script>') }));
    await findContacts({ sites: ['spa.co.uk'] }, { layer, signal: new AbortController().signal, receivesMail: async () => true, fetchHtml: fetchHtmlDep });
    expect(tabCalls.length).toBeGreaterThan(0);

    tabCalls.length = 0;
    fetchHtmlDep.mockClear();
    await findContacts({ sites: ['ivory.co.uk'], render: true }, { layer, signal: new AbortController().signal, receivesMail: async () => true, fetchHtml: fetchHtmlDep });
    expect(fetchHtmlDep).not.toHaveBeenCalled();
  });

  it('keeps blocked sites out of the direct path', async () => {
    const fetchHtmlDep = vi.fn(async (address: string) => ({ url: address, html: page(filler) }));
    await findContacts({ sites: ['private.co.uk'] }, { layer, signal: new AbortController().signal, receivesMail: async () => true, fetchHtml: fetchHtmlDep, allowed: () => false });
    expect(fetchHtmlDep).not.toHaveBeenCalled();
  });
});
