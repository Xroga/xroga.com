import { describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { PROBE_SOURCE } from '../index';

const PAGES: Record<string, string> = {
  microformats: `<main><div class="h-entry"><a class="u-url" href="https://f.example/t/1#p1"><time class="dt-published" datetime="2026-12-20">20 Dec</time></a>
    <span class="p-author h-card"><span class="p-name">Dana</span></span><div class="e-content">We need someone to rebuild our bakery website before January.</div>
    <div class="h-entry"><a class="u-url" href="https://f.example/t/1#p2"><time class="dt-published" datetime="2026-12-21">21 Dec</time></a><span class="p-author h-card"><span class="p-name">Lee</span></span>
    <div class="e-content"><blockquote>We need someone to rebuild our bakery website</blockquote>I can do it, see my portfolio.</div></div></div></main>`,
  generic: `<main><article class="post" id="post-1"><a class="username" href="/u/omar">omar</a><a href="#post-1"><time datetime="2026-12-22T10:00:00Z">yesterday</time></a>
    <p>Bonjour, nous cherchons une agence pour notre boutique Shopify.</p>
    <div class="comments"><div class="comment" id="c-9"><span class="author">ines</span><time datetime="2026-12-22T11:00:00Z">1h</time><p>Same here, following.</p></div></div></article></main>`,
  jsonld: `<script type="application/ld+json">${JSON.stringify({ '@type': 'DiscussionForumPosting', url: 'https://q.example/1', author: { name: 'Kenji' }, datePublished: '2026-12-21', text: 'Looking for a developer to connect our CRM with WhatsApp.', comment: [{ '@type': 'Comment', author: { name: 'Ana' }, datePublished: '2026-12-22', text: 'Try Zapier first.', url: 'https://q.example/1#c1' }] })}</script><p>page</p>`,
};

describe('readThread in a real page', () => {
  it('reads posts, authors, dates and replies three ways, quotes left out', async () => {
    const exe = process.env.CHROME_PATH;
    if (!exe) return;
    const browser = await chromium.launch({ executablePath: exe, headless: true });
    try {
      const page = await browser.newPage();
      const out: Record<string, string[][]> = {};
      for (const [name, html] of Object.entries(PAGES)) {
        await page.setContent(`<!doctype html><html><head><title>${name}</title></head><body>${html}</body></html>`);
        await page.evaluate(PROBE_SOURCE);
        out[name] = await page.evaluate(() => (globalThis as any).__nbProbe.readThread().rows);
      }
      expect(out.microformats).toEqual([
        ['1', '', 'Dana', '2026-12-20', expect.stringContaining('rebuild our bakery website before January'), 'https://f.example/t/1#p1'],
        ['2', '1', 'Lee', '2026-12-21', 'I can do it, see my portfolio.', 'https://f.example/t/1#p2'],
      ]);
      expect(out.microformats[0]![4]).not.toContain('portfolio');
      expect(out.generic.map(r => [r[0], r[1], r[2], r[3].slice(0, 10)])).toEqual([['1', '', 'omar', '2026-12-22'], ['2', '1', 'ines', '2026-12-22']]);
      expect(out.generic[0]![4]).toContain('Shopify');
      expect(out.generic[0]![4]).not.toContain('following');
      expect(out.jsonld.map(r => [r[0], r[1], r[2]])).toEqual([['1', '', 'Kenji'], ['2', '1', 'Ana']]);
    } finally {
      await browser.close();
    }
  }, 60_000);
});
