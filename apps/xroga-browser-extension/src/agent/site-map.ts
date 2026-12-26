// `site_map`: what a site publishes about its own pages: robots.txt (which paths crawlers may not take, where the sitemaps are) and its
// sitemaps (an index of sitemaps or a list of pages, plain or gzip), summarised by section and filterable. The idea comes from
// Crawlee (Apache-2.0: robots.txt and sitemap handling, link filtering with include and exclude patterns); written fresh.
import type { AgentTool } from './tools';
import { kids, kid, parseXml, textOf, type XNode } from './office-read';

export const SITE_MAP_TOOL: AgentTool = {
  name: 'site_map',
  source: 'agent',
  group: 'reading',
  description:
    'List the pages a public site publishes in its robots.txt and sitemaps: which paths crawlers are told to avoid, the sitemaps, and the page addresses with their last-change dates, grouped by section. include and exclude are regular expressions over the address; sitemap picks one file of a sitemap index (a part of its address); limit is how many addresses to list (default 40). Read-only, no sign-in sent.',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', maxLength: 2000 },
      include: { type: 'string', maxLength: 200 },
      exclude: { type: 'string', maxLength: 200 },
      sitemap: { type: 'string', maxLength: 200 },
      limit: { type: 'number' },
      includeDisallowed: { type: 'boolean' },
      crawler: { type: 'string', maxLength: 60, description: 'A crawler to answer for, such as Googlebot or GPTBot; without it, the rules for all.' },
      paths: { type: 'array', items: { type: 'string', maxLength: 500 }, maxItems: 50, description: 'Paths to answer: may the crawler take them, and which line of robots.txt decides.' },
    },
    required: ['url'],
    additionalProperties: false,
  },
};

export interface RobotsRule { path: string; allow: boolean; line: number }
export interface Robots {
  sitemaps: string[];
  disallow: string[];
  allow: string[];
  crawlDelay?: number;
  /** Every group by crawler name (lower case, * for all), so one crawler's own rules can be answered. */
  groups?: Record<string, { rules: RobotsRule[]; crawlDelay?: number }>;
}

/** Percent codes written one way, so /caf%c3%a9, /caf%C3%A9 and /café are one path and %61 is a (the comparison RFC 9309 asks for). */
function samePath(path: string): string {
  const plain = path.replace(/%([0-9a-f]{2})/gi, (m, hex: string) => { const c = String.fromCharCode(parseInt(hex, 16)); return /[A-Za-z0-9\-._~]/.test(c) ? c : m.toUpperCase(); });
  return plain.replace(/[^\x21-\x7e]+/gu, part => { try { return encodeURIComponent(part); } catch { return part; } });
}

/** The groups of the file (the ones that share a name are one), the rules every crawler must follow (the group for *), and the sitemaps, relative ones made whole. */
export function parseRobots(text: string, origin?: string): Robots {
  const groups: NonNullable<Robots['groups']> = {};
  const sitemaps: string[] = [];
  let names: string[] = [];
  let rulesBegan = true;
  text.slice(0, 2_097_152).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    const at = line.indexOf(':');
    if (at < 0) return;
    const key = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (key === 'sitemap') {
      try { const u = new URL(value, origin); if (value && /^https?:$/.test(u.protocol)) sitemaps.push(u.href); } catch { /* not an address */ }
    } else if (key === 'user-agent') {
      // Lines of names that follow each other share the rules below them; a name after rules starts a new group.
      if (rulesBegan) names = [];
      rulesBegan = false;
      const name = value.startsWith('*') ? '*' : (/^[a-z_-]+/i.exec(value)?.[0].toLowerCase() ?? '');
      if (name) { names.push(name); groups[name] ??= { rules: [] }; }
    } else if (key === 'allow' || key === 'disallow') {
      rulesBegan = true;
      if (value) for (const n of names) groups[n]!.rules.push({ path: samePath(value), allow: key === 'allow', line: i + 1 });
    } else if (key === 'crawl-delay' && value && Number.isFinite(Number(value))) for (const n of names) groups[n]!.crawlDelay = Number(value);
  });
  const all = groups['*'];
  return {
    sitemaps, groups,
    disallow: (all?.rules ?? []).filter(r => !r.allow).map(r => r.path),
    allow: (all?.rules ?? []).filter(r => r.allow).map(r => r.path),
    ...(all?.crawlDelay !== undefined ? { crawlDelay: all.crawlDelay } : {}),
  };
}

/** Whether a path fits a rule (* is anything, a $ at the end is the end). Walks the text once, so a rule full of stars cannot hold the browser up as a regular expression could. */
export function ruleFits(rule: string, path: string): boolean {
  const end = rule.endsWith('$');
  const parts = (end ? rule.slice(0, -1) : rule).split(/\*+/);
  if (parts.length === 1) return end ? path === parts[0] : path.startsWith(parts[0]!);
  if (!path.startsWith(parts[0]!)) return false;
  let at = parts[0]!.length;
  const last = parts.length - 1;
  for (let i = 1; i < last; i++) {
    const hit = path.indexOf(parts[i]!, at);
    if (hit < 0) return false;
    at = hit + parts[i]!.length;
  }
  return end ? path.length - parts[last]!.length >= at && path.endsWith(parts[last]!) : path.indexOf(parts[last]!, at) >= 0;
}

/** The rule that decides a path for a crawler: the longest that fits, Allow on a tie (RFC 9309). A crawler without a group of its own follows *. */
export function robotsRule(path: string, robots: Robots, crawler = '*'): RobotsRule | undefined {
  const own = robots.groups?.[/^[a-z_-]+/i.exec(crawler)?.[0].toLowerCase() ?? '*'];
  const rules = (own ?? robots.groups?.['*'])?.rules ?? [...robots.disallow.map(p => ({ path: samePath(p), allow: false, line: 0 })), ...robots.allow.map(p => ({ path: samePath(p), allow: true, line: 0 }))];
  const plain = samePath(path);
  let best: RobotsRule | undefined;
  for (const r of rules) if (ruleFits(r.path, plain) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow && !best.allow))) best = r;
  return best;
}

export function allowedByRobots(path: string, robots: Robots, crawler = '*'): boolean {
  return robotsRule(path, robots, crawler)?.allow ?? true;
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
}
export interface ParsedSitemap {
  kind: 'index' | 'pages';
  entries: SitemapEntry[];
}

export function parseSitemap(xml: string): ParsedSitemap {
  // A sitemap may also be a plain list, one address on each line.
  if (!xml.trimStart().startsWith('<')) return { kind: 'pages', entries: xml.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => /^https?:\/\/\S+$/i.test(l)).map(loc => ({ loc })) };
  const root = parseXml(xml).children.find((c): c is XNode => typeof c !== 'string');
  if (!root) return { kind: 'pages', entries: [] };
  const index = root.name === 'sitemapindex';
  const entries: SitemapEntry[] = [];
  for (const n of kids(root, index ? 'sitemap' : 'url')) {
    const loc = textOf(kid(n, 'loc')).trim();
    if (!/^https?:\/\//i.test(loc)) continue;
    const lastmod = textOf(kid(n, 'lastmod')).trim();
    entries.push({ loc, ...(lastmod ? { lastmod } : {}) });
  }
  return { kind: index ? 'index' : 'pages', entries };
}

/** Counts by section: the first path segment, and the next ones while one section holds most of the pages. */
export function sections(urls: string[]): Array<{ section: string; count: number }> {
  const parts = urls.map(u => {
    try {
      return new URL(u).pathname.split('/').filter(Boolean);
    } catch {
      return [];
    }
  });
  let depth = 1;
  const keyOf = (p: string[]) => `/${p.slice(0, depth).join('/')}${p.length > depth ? '/' : ''}`;
  for (; depth < 2; depth++) {
    const counts = new Map<string, number>();
    for (const p of parts) counts.set(keyOf(p), (counts.get(keyOf(p)) ?? 0) + 1);
    const top = Math.max(...counts.values(), 0);
    if (top < parts.length * 0.8 || parts.length < 20) break;
  }
  const counts = new Map<string, number>();
  for (const p of parts) counts.set(keyOf(p), (counts.get(keyOf(p)) ?? 0) + 1);
  return [...counts.entries()].map(([section, count]) => ({ section, count })).sort((a, b) => b.count - a.count);
}

export interface SiteMapReport {
  origin: string;
  robots?: Robots;
  robotsFound: boolean;
  sitemapsListed: string[];
  sitemapsRead: string[];
  entries: SitemapEntry[];
  truncated: boolean;
  notes: string[];
}

const NL = String.fromCharCode(10);

export function describeSiteMap(report: SiteMapReport, options: { include?: string; exclude?: string; limit?: number; includeDisallowed?: boolean; crawler?: string; paths?: string[] } = {}): string {
  const limit = Math.max(1, Math.min(300, Math.floor(options.limit ?? 40)));
  const out: string[] = [`site_map for ${report.origin}`];
  if (report.robotsFound && report.robots) {
    const r = report.robots;
    out.push(`robots.txt: found. For all crawlers: ${r.disallow.length} disallowed path rule${r.disallow.length === 1 ? '' : 's'}${r.disallow.length ? ` (${r.disallow.slice(0, 12).join(' ')}${r.disallow.length > 12 ? ' …' : ''})` : ''}${r.allow.length ? `, ${r.allow.length} allow rule${r.allow.length === 1 ? '' : 's'}` : ''}${r.crawlDelay ? `, crawl delay ${r.crawlDelay} s` : ''}.`);
    const who = options.crawler?.trim();
    if (who) {
      const own = r.groups?.[/^[a-z_-]+/i.exec(who)?.[0].toLowerCase() ?? ''];
      out.push(own ? `${who} has its own group: ${own.rules.length} rule${own.rules.length === 1 ? '' : 's'}${own.rules.length ? ` (${own.rules.slice(0, 12).map(x => `${x.allow ? 'Allow' : 'Disallow'} ${x.path}`).join(', ')}${own.rules.length > 12 ? ' …' : ''})` : ''}${own.crawlDelay !== undefined ? `, crawl delay ${own.crawlDelay} s` : ''}. The rules for all do not apply to it.` : `${who} is not named: it follows the rules for all.`);
    }
    for (const given of options.paths ?? []) {
      let path = given;
      try { const u = new URL(given, report.origin); path = u.pathname + u.search; } catch { /* as written */ }
      const rule = robotsRule(path, r, who || '*');
      out.push(`${path}: ${!rule || rule.allow ? 'allowed' : 'not allowed'} for ${who || 'all crawlers'} (${rule ? `line ${rule.line}: ${rule.allow ? 'Allow' : 'Disallow'}: ${rule.path}` : 'no rule fits'}).`);
    }
  } else out.push('robots.txt: not found.');
  out.push(report.sitemapsListed.length ? `Sitemaps named: ${report.sitemapsListed.slice(0, 8).join(', ')}${report.sitemapsListed.length > 8 ? ' …' : ''}` : 'Sitemaps named: none (the usual addresses were tried).');
  if (report.sitemapsRead.length) out.push(`Sitemap files read (${report.sitemapsRead.length}): ${report.sitemapsRead.slice(0, 6).join(', ')}${report.sitemapsRead.length > 6 ? ' …' : ''}`);
  out.push(...report.notes);
  let entries = report.entries;
  let include: RegExp | undefined;
  let exclude: RegExp | undefined;
  try {
    if (options.include) include = new RegExp(options.include, 'i');
    if (options.exclude) exclude = new RegExp(options.exclude, 'i');
  } catch (error) {
    return `error: the include or exclude pattern is not a valid regular expression (${error instanceof Error ? error.message.slice(0, 100) : 'invalid'}).`;
  }
  const total = entries.length;
  if (include) entries = entries.filter(e => include!.test(e.loc));
  if (exclude) entries = entries.filter(e => !exclude!.test(e.loc));
  let blocked = 0;
  if (report.robots && !options.includeDisallowed) {
    entries = entries.filter(e => {
      let path = '/';
      try {
        const u = new URL(e.loc);
        path = u.pathname + u.search;
      } catch { /* keep */ }
      const ok = allowedByRobots(path, report.robots!, options.crawler?.trim() || '*');
      if (!ok) blocked++;
      return ok;
    });
  }
  if (!total) {
    out.push('No page addresses were found.');
    return out.join(NL);
  }
  out.push(`Pages: ${total}${report.truncated ? '+ (reading stopped at the size limit)' : ''} in the files read; ${entries.length} after filters${blocked ? `; ${blocked} left out because robots.txt disallows them (includeDisallowed true lists them)` : ''}.`);
  const groups = sections(entries.map(e => e.loc)).slice(0, 12);
  if (groups.length) out.push(`By section: ${groups.map(g => `${g.section} ${g.count}`).join(', ')}`);
  out.push(`First ${Math.min(limit, entries.length)}:`, ...entries.slice(0, limit).map(e => `${e.loc}${e.lastmod ? `  (${e.lastmod})` : ''}`));
  if (entries.length > limit) out.push(`… ${entries.length - limit} more: narrow with include or exclude, or raise limit.`);
  return out.join(NL);
}
