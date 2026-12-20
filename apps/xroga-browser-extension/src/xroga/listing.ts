// A sitemap or a news feed read as a plain list of pages. The shapes and the traps (a prolog comment before the XML, CDATA, rel="self" and comment links in Atom, an index of sitemaps) are the ones
// trafilatura's sitemap and feed code handles; written here with regular expressions because a service worker has no DOM parser.

const PROLOG = /^(?:[\uFEFF\s]*<!--[\s\S]*?-->)*[\uFEFF\s]*/;
const SITEMAP_ROOT = /<(?:[\w.-]+:)?(sitemapindex|urlset)\b/;
const FEED_ROOT = /<(rss|(?:\w+:)?RDF|(?:[\w.-]+:)?feed)\b/i;
const MAX_LINES = 500;

const decode = (s: string): string =>
  s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();

function tag(block: string, name: string): string | undefined {
  const m = new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}>`, 'i').exec(block);
  return m ? decode(m[1]!) : undefined;
}

function blocks(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>[\\s\\S]*?</(?:[\\w.-]+:)?${name}>`, 'gi'))].map(m => m[0]);
}

/** The address an Atom entry stands for: not its own feed (rel=self), not its comments (rel=replies), not an enclosure. */
function atomLink(entry: string): string | undefined {
  for (const m of entry.matchAll(/<link\b([^>]*)\/?>/gi)) {
    const attrs = Object.fromEntries([...m[1]!.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)].map(a => [a[1]!.toLowerCase(), a[3]!]));
    const rel = (attrs.rel ?? '').toLowerCase();
    if (attrs.href && (rel === '' || rel === 'alternate' || rel === 'related') && !/atom\+xml/i.test(attrs.type ?? '')) return decode(attrs.href);
  }
  return undefined;
}

/** A compact list of pages when the text is a sitemap, a sitemap index, an RSS or an Atom feed; undefined for anything else. */
export function listingOf(body: string): string | undefined {
  const xml = body.replace(PROLOG, '');
  if (!xml.startsWith('<') || xml.length < 20) return undefined;
  const sitemap = SITEMAP_ROOT.exec(xml.slice(0, 2_000));
  if (sitemap) {
    const index = sitemap[1] === 'sitemapindex';
    const entries = blocks(xml, index ? 'sitemap' : 'url').map(b => ({ loc: tag(b, 'loc'), last: tag(b, 'lastmod') })).filter(e => !!e.loc);
    const lines = entries.slice(0, MAX_LINES).map(e => (e.last ? `${e.loc ?? ''}  (${e.last.slice(0, 10)})` : e.loc ?? ''));
    return `${index ? `Sitemap index: ${entries.length} sitemaps (read each one for its pages)` : `Sitemap: ${entries.length} pages`}${entries.length > MAX_LINES ? `; first ${MAX_LINES} shown` : ''}\n${lines.join('\n')}`;
  }
  const feed = FEED_ROOT.exec(xml.slice(0, 2_000));
  if (feed) {
    const atom = /feed$/i.test(feed[1]!);
    const items = blocks(xml, atom ? 'entry' : 'item').map(b => ({
      title: tag(b, 'title'),
      link: atom ? atomLink(b) : tag(b, 'link') ?? tag(b, 'guid'),
      date: tag(b, atom ? 'updated' : 'pubDate') ?? tag(b, 'published') ?? tag(b, 'date'),
    })).filter(i => i.link);
    if (!items.length) return undefined;
    const title = tag(xml.replace(/<(?:[\w.-]+:)?(?:item|entry)\b[\s\S]*$/i, ''), 'title');
    const lines = items.slice(0, MAX_LINES).map(i => `${i.title ?? '(no title)'} — ${i.link}${i.date ? ` (${i.date.slice(0, 16)})` : ''}`);
    return `Feed${title ? ` "${title}"` : ''}: ${items.length} entries${items.length > MAX_LINES ? `; first ${MAX_LINES} shown` : ''}\n${lines.join('\n')}`;
  }
  return undefined;
}
