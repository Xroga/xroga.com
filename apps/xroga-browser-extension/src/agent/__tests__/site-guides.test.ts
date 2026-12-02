import { describe, expect, it } from 'vitest';
import { discoverSiteGuides, parseMcpCard, renderSiteGuides } from '../site-guides';
import type { FetchLike } from '../well-known-skills';

const reply = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, headers: { get: () => null }, arrayBuffer: async () => new TextEncoder().encode(body).buffer as ArrayBuffer });
const site = (files: Record<string, string>): FetchLike => async url => reply(files[new URL(url).pathname] ?? '', url.endsWith('x') ? false : (new URL(url).pathname in files));

describe('site guides', () => {
  it('reads llms.txt and the MCP card a site publishes about itself', async () => {
    const g = await discoverSiteGuides('https://app.example', site({
      '/llms.txt': '# Example\nA billing tool. Invoices live under /invoices.',
      '/.well-known/mcp/server-card.json': JSON.stringify({ name: 'Example MCP', remotes: [{ url: 'https://mcp.example/sse' }], description: 'Invoices and customers' }),
    }));
    expect(g.llms).toContain('A billing tool');
    expect(g.mcp).toEqual([{ name: 'Example MCP', url: 'https://mcp.example/sse', description: 'Invoices and customers' }]);
    const text = renderSiteGuides(g, 'app.example');
    expect(text).toContain('unverified');
    expect(text).toContain('https://mcp.example/sse');
  });

  it('a site with nothing published, or one that answers every path with its home page, adds nothing', async () => {
    expect(await discoverSiteGuides('https://plain.example', site({}))).toMatchObject({ llms: '', mcp: [] });
    const html = await discoverSiteGuides('https://spa.example', site({ '/llms.txt': '<!doctype html><html><body>home</body></html>' }));
    expect(html.llms).toBe('');
    expect(renderSiteGuides(html, 'spa.example')).toBe('');
  });

  it('never fails when a fetch throws, and ignores cards without a name or an https address', async () => {
    const throwing: FetchLike = async () => { throw new Error('offline'); };
    expect(await discoverSiteGuides('https://down.example', throwing)).toMatchObject({ llms: '', mcp: [] });
    expect(parseMcpCard('not json')).toEqual([]);
    expect(parseMcpCard(JSON.stringify({ url: 'http://insecure.example' }))).toEqual([]);
  });
});
