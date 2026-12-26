import { describe, expect, it, vi } from 'vitest';
import { planAddress, readAddress, readJsonInSite } from '../site-read';

const ok = (text: string, data?: unknown) => ({ ok: true, text, data });
const page = (body: string) => `head\n<<<page-content n>>>\n${body}\n<<<end-page-content n>>>`;
const signal = new AbortController().signal;

describe('what sort of address it is', () => {
  it.each([
    ['https://www.reddit.com/r/forhire/search.json?q=web&sort=new&raw_json=1&limit=50', 'site-data', 'https://www.reddit.com/r/forhire/search?q=web&sort=new'],
    ['https://forum.example.org/latest.json', 'site-data', 'https://forum.example.org/latest'],
    ['https://blog.example.com/index.rss', 'site-data', 'https://blog.example.com/'],
    ['https://www.reddit.com/r/forhire', 'page', undefined],
    ['https://en.wikipedia.org/wiki/Paris', 'page', undefined],
    ['https://hn.algolia.com/api/v1/search?query=x', 'service', undefined],
    ['https://api.github.com/repos/a/b', 'service', undefined],
    ['https://raw.githubusercontent.com/a/b/main/README.md', 'service', undefined],
    ['https://example.com/llms.txt', 'service', undefined],
    ['https://example.com/report.pdf', 'service', undefined],
    ['not an address', 'service', undefined],
  ])('%s', (url, kind, page) => {
    const plan = planAddress(url);
    expect(plan.kind).toBe(kind);
    expect((plan as { page?: string }).page).toBe(page);
  });
});

describe('reading it the way a person goes in', () => {
  const layerOf = (call: ReturnType<typeof vi.fn>) => ({ call, wrap: (t: string) => `<${t}>` }) as never;

  it('opens the site’s own page before its data, then closes the tab', async () => {
    const seen: string[] = [];
    const call = vi.fn(async (tool: string, args: Record<string, unknown>) => {
      seen.push(`${tool} ${String(args.action ?? args.kind)} ${String(args.url ?? args.urlPattern ?? '')}`.trim());
      if (tool === 'tabs') return ok('', { opened: 7 });
      return ok(page('fetch · GET /x\nbody (secrets hidden):\n{"a": [1, 2]}'), { fetched: true, status: 200 });
    });
    expect(await readJsonInSite(layerOf(call), 'https://www.site.com/r/x/search.json?q=1', signal)).toEqual({ a: [1, 2] });
    expect(seen).toEqual(['tabs open https://www.site.com/r/x/search?q=1', 'diagnostics fetch https://www.site.com/r/x/search.json?q=1', 'tabs close']);
  });

  it('reads an ordinary page in the browser and never asks the server for it', async () => {
    const server = vi.fn();
    const call = vi.fn(async (tool: string) => (tool === 'tabs' ? ok('', { opened: 7 }) : ok(page('Paris is the capital. '.repeat(60)))));
    const got = await readAddress({ url: 'https://en.wikipedia.org/wiki/Paris' }, { layer: layerOf(call), signal, server, allowed: () => true, shape: b => b });
    expect(got.isError).toBe(false);
    expect(got.text).toContain('Paris is the capital');
    expect(server).not.toHaveBeenCalled();
  });

  it('asks the server for a published service, and when no tab could read the page', async () => {
    const server = vi.fn(async () => ({ text: 'from the server', isError: false }));
    const call = vi.fn(async () => ({ ok: false, text: 'no tab' }));
    const deps = { layer: layerOf(call), signal, server, allowed: () => true, shape: (b: string) => b };
    expect((await readAddress({ url: 'https://api.github.com/repos/a/b' }, deps)).text).toBe('from the server');
    expect(call).not.toHaveBeenCalled();
    expect((await readAddress({ url: 'https://example.com/' }, deps)).text).toBe('from the server');
  });

  it('leaves a human check to the person instead of going round it', async () => {
    const server = vi.fn();
    const call = vi.fn(async (tool: string) => (tool === 'tabs' ? ok('', { opened: 7 }) : { ...ok(page('Verify you are human. Checking your browser before accessing. Cloudflare')), page: { title: 'Just a moment...' } }));
    const got = await readAddress({ url: 'https://example.com/' }, { layer: layerOf(call), signal, server, allowed: () => true, shape: b => b });
    expect(server).not.toHaveBeenCalled();
    expect(got.isError).toBe(true);
  });
});
