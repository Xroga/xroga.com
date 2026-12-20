import { describe, expect, it } from 'vitest';
import { listingOf } from '../listing';

describe('sitemaps and feeds as page lists', () => {
  it('reads a sitemap with a comment before the prolog, and CDATA', () => {
    const out = listingOf('<!-- generated -->\n<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://a.com/x?a=1&amp;b=2</loc><lastmod>2026-12-01T10:00:00Z</lastmod></url><url><loc><![CDATA[https://a.com/y]]></loc></url></urlset>');
    expect(out).toContain('Sitemap: 2 pages');
    expect(out).toContain('https://a.com/x?a=1&b=2  (2026-12-01)');
    expect(out).toContain('https://a.com/y');
  });
  it('reads a sitemap index and says to read each one', () => {
    const out = listingOf('<?xml version="1.0"?><sitemapindex><sitemap><loc>https://a.com/s1.xml</loc></sitemap><sitemap><loc>https://a.com/s2.xml</loc></sitemap></sitemapindex>');
    expect(out).toContain('Sitemap index: 2 sitemaps');
    expect(out).toContain('https://a.com/s2.xml');
  });
  it('reads RSS items', () => {
    const out = listingOf('<?xml version="1.0"?><rss><channel><title>News</title><item><title>One</title><link>https://a.com/1</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>');
    expect(out).toContain('Feed "News": 1 entries');
    expect(out).toContain('One — https://a.com/1');
  });
  it('reads Atom entries and skips the feed itself and the comments link', () => {
    const out = listingOf('<feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title><entry><title>Post</title><link rel="replies" href="https://a.com/p/comments"/><link rel="self" href="https://a.com/p.atom"/><link rel="alternate" href="https://a.com/p"/><updated>2026-12-02T08:00:00Z</updated></entry></feed>');
    expect(out).toContain('Post — https://a.com/p ');
    expect(out).not.toContain('comments');
  });
  it('leaves other text alone', () => {
    expect(listingOf('<html><body>hello</body></html>')).toBeUndefined();
    expect(listingOf('{"a":1}')).toBeUndefined();
  });
  it('caps a huge sitemap', () => {
    const urls = Array.from({ length: 900 }, (_, i) => `<url><loc>https://a.com/${i}</loc></url>`).join('');
    const out = listingOf(`<urlset>${urls}</urlset>`)!;
    expect(out).toContain('Sitemap: 900 pages; first 500 shown');
    expect(out.split('\n').length).toBe(501);
  });
});
