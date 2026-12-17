// The vendor's own skills. A product's makers often publish a skill for AI agents in their own GitHub repository (supabase/agent-skills holds the Supabase skill,
// cloudflare/skills the Cloudflare one, stripe/ai the Stripe one). When a task is about a product, the method its makers wrote is the best one, so this offers it.
//
// Who the makers are is never guessed. A GitHub name proves nothing about who owns a product: anyone can register "<product>" or "<product>-labs" and fill a repository with
// instructions meant for an agent. So the lookup goes only to the owners in VERIFIED_VENDORS, each checked by hand to be the product's own well-known organisation, and it makes
// no request at all for any other name (nothing about the site the person is on is sent anywhere). A skill is read from one exact commit, so what was listed is what is opened.
// Everything it returns is still third-party text: unverified, never a permission, never a change to the task. The lookups go through the fetch the run is given.
import type { FetchLike } from './well-known-skills';
import type { OnlineCandidate } from './online-skills';

export const VENDOR_PROVIDER = 'vendor';

/** Product name to the GitHub organisation and repository its makers publish skills in. Checked by hand; add a product only after confirming the owner is the maker. */
export const VERIFIED_VENDORS: Readonly<Record<string, { owner: string; repo: string }>> = {
  supabase: { owner: 'supabase', repo: 'agent-skills' },
  cloudflare: { owner: 'cloudflare', repo: 'skills' },
  stripe: { owner: 'stripe', repo: 'ai' },
  vercel: { owner: 'vercel-labs', repo: 'agent-skills' },
  microsoft: { owner: 'microsoft', repo: 'skills' },
  anthropic: { owner: 'anthropics', repo: 'skills' },
  firebase: { owner: 'firebase', repo: 'agent-skills' },
  sentry: { owner: 'getsentry', repo: 'skills' },
  posthog: { owner: 'PostHog', repo: 'skills' },
  hashicorp: { owner: 'hashicorp', repo: 'agent-skills' },
  n8n: { owner: 'n8n-io', repo: 'skills' },
  expo: { owner: 'expo', repo: 'skills' },
  // Added 2026-12-05 after checking each owner is the product's own organisation and each repository holds SKILL.md files (gh api, tree listing).
  notion: { owner: 'makenotion', repo: 'skills' },
  neon: { owner: 'neondatabase', repo: 'agent-skills' },
  clerk: { owner: 'clerk', repo: 'skills' },
  auth0: { owner: 'auth0', repo: 'agent-skills' },
  render: { owner: 'render-oss', repo: 'skills' },
  twilio: { owner: 'twilio', repo: 'ai' },
  huggingface: { owner: 'huggingface', repo: 'skills' },
  shopify: { owner: 'Shopify', repo: 'Shopify-AI-Toolkit' },
  upstash: { owner: 'upstash', repo: 'skills' },
  mongodb: { owner: 'mongodb', repo: 'agent-skills' },
  redis: { owner: 'redis', repo: 'agent-skills' },
  datadog: { owner: 'datadog-labs', repo: 'agent-skills' },
  elastic: { owner: 'elastic', repo: 'agent-skills' },
  algolia: { owner: 'algolia', repo: 'skills' },
  openai: { owner: 'openai', repo: 'skills' },
  gemini: { owner: 'google-gemini', repo: 'gemini-skills' },
  google: { owner: 'googleworkspace', repo: 'cli' },
  pinecone: { owner: 'pinecone-io', repo: 'skills' },
  docker: { owner: 'docker', repo: 'skills' },
  planetscale: { owner: 'planetscale', repo: 'skills' },
  prisma: { owner: 'prisma', repo: 'skills' },
  browserbase: { owner: 'browserbase', repo: 'skills' },
  apify: { owner: 'apify', repo: 'agent-skills' },
};

/** Products a request names outright ("set up Supabase auth", "a Stripe webhook"): a word that is a verified vendor. The product the person names is the one whose makers' skill is wanted. */
export function vendorsFromText(request: string): string[] {
  const seen = new Set<string>();
  for (const w of request.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []) if (Object.hasOwn(VERIFIED_VENDORS, w)) seen.add(w);
  return [...seen];
}

/** The product named by a host: its registrable name (dash.cloudflare.com and cloudflare.com give "cloudflare"). Only a name in VERIFIED_VENDORS is ever looked up. */
export function vendorOfHost(host: string): string | undefined {
  const labels = host.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (labels.length < 2 || /^\d+$/.test(labels.at(-1)!)) return undefined;
  const second = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu']);
  const name = labels.length >= 3 && second.has(labels.at(-2)!) && labels.at(-1)!.length === 2 ? labels.at(-3)! : labels.at(-2)!;
  return /^[a-z0-9][a-z0-9-]{0,37}$/.test(name) ? name : undefined;
}

/** Products a request is about, from the names of the skills that fit it: a word that begins at least two of the top skills' names is a product ("supabase-…" x3). */
export function vendorsFromSkillIds(ids: readonly string[]): string[] {
  const count = new Map<string, number>();
  for (const id of ids.slice(0, 6)) {
    const first = id.toLowerCase().split(/[-_.]/)[0] ?? '';
    if (first.length >= 3 && /^[a-z0-9]+$/.test(first)) count.set(first, (count.get(first) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/** Whether a product is one whose makers' repository is known; only then is anything looked up. */
export const isVerifiedVendor = (vendor: string): boolean => Object.hasOwn(VERIFIED_VENDORS, vendor);

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{3,}/g) ?? []);

/** How well a skill's folder name fits the request: shared words, and a folder named after the product counts most. */
export function rankVendorSkill(vendor: string, path: string, request: string): number {
  const dir = path.replace(/\/SKILL\.md$/i, '').split('/').pop() ?? '';
  const want = words(request);
  let score = 0;
  for (const w of words(dir.replace(/[-_]/g, ' '))) if (want.has(w)) score += 2;
  if (dir.toLowerCase() === vendor) score += 3;
  return score;
}

interface TreeEntry { path?: string; type?: string }

async function readJson(fetchImpl: FetchLike, url: string, signal: AbortSignal): Promise<unknown | null> {
  try {
    const r = await fetchImpl(url, { signal, credentials: 'omit', redirect: 'error', headers: { accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const bytes = await r.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 2_000_000) return null;
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/** What was found for a product, kept for a few hours so the same product is not asked about again and again. */
const CACHE_MS = 6 * 3_600_000;
const cache = new Map<string, { at: number; found: OnlineCandidate[] }>();
export function clearVendorCache(): void { cache.clear(); }

/**
 * The skills of a verified maker's repository, best fit for the request first, read from the repository's current commit. None, and no request, for a product that is not in
 * VERIFIED_VENDORS. When the commit cannot be pinned the skills are still listed, but with a confidence too low for any to be opened automatically.
 */
export async function vendorSkills(vendor: string, request: string, fetchImpl: FetchLike, limit = 3, timeoutMs = 4_000): Promise<OnlineCandidate[]> {
  if (!isVerifiedVendor(vendor)) return [];
  const { owner, repo } = VERIFIED_VENDORS[vendor]!;
  return skillsInRepo(vendor, owner, repo, request, fetchImpl, limit, timeoutMs);
}

/** The SKILL.md files of one repository (already known to belong to the maker), best fit first, from its current commit. */
async function skillsInRepo(vendor: string, owner: string, repo: string, request: string, fetchImpl: FetchLike, limit: number, timeoutMs: number): Promise<OnlineCandidate[]> {
  const hit = cache.get(`${owner}/${repo}`);
  const order = (found: OnlineCandidate[]) => [...found].sort((a, b) => rankVendorSkill(vendor, b.fetchUrl, request) - rankVendorSkill(vendor, a.fetchUrl, request)).slice(0, limit);
  if (hit && Date.now() - hit.at < CACHE_MS) return order(hit.found);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const commit = (await readJson(fetchImpl, `https://api.github.com/repos/${owner}/${repo}/commits/HEAD`, ctl.signal)) as { sha?: unknown } | null;
    const sha = typeof commit?.sha === 'string' && /^[a-f0-9]{40}$/.test(commit.sha) ? commit.sha : undefined;
    const tree = (await readJson(fetchImpl, `https://api.github.com/repos/${owner}/${repo}/git/trees/${sha ?? 'HEAD'}?recursive=1`, ctl.signal)) as { tree?: TreeEntry[] } | null;
    let paths = (tree?.tree ?? []).filter(e => e.type === 'blob' && typeof e.path === 'string' && /(?:^|\/)SKILL\.md$/i.test(e.path)).map(e => e.path!).slice(0, 300);
    // The API refused (its anonymous allowance is small): the usual place of the main skill is listed by address, unpinned and so never opened automatically.
    if (!paths.length && !tree) {
      const guess = `skills/${vendor}/SKILL.md`;
      try {
        const r = await fetchImpl(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${guess}`, { signal: ctl.signal, credentials: 'omit', redirect: 'error', headers: { accept: 'text/plain' } });
        if (r.ok) paths = [guess];
      } catch { /* not there */ }
    }
    const found = paths
      .map(path => ({ path, score: rankVendorSkill(vendor, path, request) }))
      .sort((a, b) => b.score - a.score || a.path.length - b.path.length)
      .slice(0, 8)
      .map(({ path, score }, index): OnlineCandidate => {
        const dir = path.replace(/\/SKILL\.md$/i, '').split('/').pop() ?? path;
        return {
          id: `online:${VENDOR_PROVIDER}:${owner}/${repo}/${path.replace(/\/SKILL\.md$/i, '')}`,
          provider: VENDOR_PROVIDER,
          name: dir,
          description: `Published by ${owner} (the maker) in ${owner}/${repo}`,
          confidence: Math.min(sha ? 0.95 : 0.6, 0.6 + score * 0.08 - index * 0.02),
          fetchUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${sha ?? 'HEAD'}/${path}`,
        };
      });
    // Not kept when the lookup failed outright (the API refused and nothing was listed): the next run may be allowed.
    if (found.length || tree) cache.set(`${owner}/${repo}`, { at: Date.now(), found });
    return order(found);
  } finally {
    clearTimeout(timer);
  }
}

/** A vendor skill's file must be a SKILL.md in a verified maker's repository, on GitHub's raw host, at a commit (or HEAD). */
export function isVendorSkillUrl(url: URL): boolean {
  if (url.protocol !== 'https:' || url.hostname !== 'raw.githubusercontent.com' || url.username || url.password) return false;
  const m = /^\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})\/(HEAD|[a-f0-9]{40})\/(?:[A-Za-z0-9._-]+\/)*SKILL\.md$/.exec(url.pathname);
  return !!m && (Object.values(VERIFIED_VENDORS).some(v => v.owner === m[1] && v.repo === m[2]) || PROVEN.has(`${m[1]}/${m[2]}`.toLowerCase()));
}

// ---- Any product, proven from its own website -------------------------------------------------------------------------------------------------------------------------------
// A hand-checked list cannot cover every product. For any site the agent is on, the proof of who owns a GitHub organisation comes from BOTH sides: the site's own home page links
// to the organisation, and the organisation's own profile names that same site (its `blog` field). Anyone can set their organisation's blog to someone else's address, and
// nobody but the site's owner can put a link on the site, so only a link in both directions counts. Nothing here is guessed from a name.

/** Repositories proven to belong to a site's maker in this session (owner/repo, lower case); a skill file of one of them may be opened like a verified vendor's. */
const PROVEN = new Set<string>();
const DOMAIN_CACHE = new Map<string, { at: number; found: OnlineCandidate[] }>();
export function clearDomainCache(): void { DOMAIN_CACHE.clear(); PROVEN.clear(); }

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu']);
/** The registrable domain of a host: dash.example.com gives example.com, shop.example.co.uk gives example.co.uk. */
export function registrableDomain(host: string): string | undefined {
  const labels = host.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (labels.length < 2 || /^\d+$/.test(labels.at(-1)!) || labels.some(l => !/^[a-z0-9-]{1,63}$/.test(l))) return undefined;
  const take = labels.length >= 3 && SECOND_LEVEL.has(labels.at(-2)!) && labels.at(-1)!.length === 2 ? 3 : 2;
  return labels.slice(-take).join('.');
}

const NOT_AN_ORG = new Set(['features', 'about', 'sponsors', 'orgs', 'topics', 'collections', 'pricing', 'login', 'join', 'marketplace', 'enterprise', 'security', 'settings', 'trending', 'explore', 'apps', 'readme', 'github', 'site', 'contact']);
/** GitHub organisations or users a home page links to, most frequent first. */
export function githubLinksIn(html: string): string[] {
  const count = new Map<string, number>();
  for (const m of html.matchAll(/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?=[\/"'\s<>?#)]|$)/gi)) {
    const org = m[1]!.toLowerCase();
    if (!NOT_AN_ORG.has(org)) count.set(org, (count.get(org) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([org]) => org).slice(0, 3);
}

async function readText(fetchImpl: FetchLike, url: string, signal: AbortSignal, max: number): Promise<string | null> {
  try {
    const r = await fetchImpl(url, { signal, credentials: 'omit', redirect: 'follow', headers: { accept: 'text/html' } } as never);
    if (!r.ok) return null;
    const bytes = await r.arrayBuffer();
    return new TextDecoder().decode(bytes.byteLength > max ? bytes.slice(0, max) : bytes);
  } catch {
    return null;
  }
}

/**
 * The skills a site's own makers publish, for ANY site: found by following the home page's link to its GitHub organisation, accepted only when that organisation's profile names the
 * same site back, then read from the organisation's skill repositories. None (and no skill file opened) when either direction of the link is missing.
 */
export async function skillsForDomain(host: string, request: string, fetchImpl: FetchLike, limit = 3, timeoutMs = 6_000): Promise<OnlineCandidate[]> {
  const domain = registrableDomain(host);
  if (!domain || isVerifiedVendor(vendorOfHost(host) ?? '')) return [];
  const hit = DOMAIN_CACHE.get(domain);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.found.slice(0, limit);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const home = await readText(fetchImpl, `https://${domain}/`, ctl.signal, 400_000);
    const orgs = home ? githubLinksIn(home) : [];
    for (const org of orgs) {
      const profile = (await readJson(fetchImpl, `https://api.github.com/orgs/${org}`, ctl.signal)) as { login?: unknown; blog?: unknown; type?: unknown } | null;
      const blog = typeof profile?.blog === 'string' ? profile.blog.trim() : '';
      let named: string | undefined;
      try { named = registrableDomain(new URL(/^https?:/i.test(blog) ? blog : `https://${blog}`).hostname); } catch { /* no site named */ }
      if (named !== domain) continue; // the organisation does not name this site back: not proven
      const repos = (await readJson(fetchImpl, `https://api.github.com/orgs/${org}/repos?per_page=100&sort=pushed`, ctl.signal)) as Array<{ name?: unknown; archived?: unknown; fork?: unknown }> | null;
      const wanted = (repos ?? [])
        .filter(r => typeof r.name === 'string' && !r.archived && !r.fork && /skill|agent|\bai\b|^ai$|mcp|toolkit/i.test(r.name as string))
        .map(r => r.name as string)
        .slice(0, 3);
      const found: OnlineCandidate[] = [];
      for (const repo of wanted) {
        PROVEN.add(`${org}/${repo}`.toLowerCase());
        const skills = await skillsInRepo(domain, org, repo, request, fetchImpl, limit, Math.max(1_500, timeoutMs / 2));
        found.push(...skills);
      }
      if (found.length) {
        const ordered = found.sort((a, b) => b.confidence - a.confidence).slice(0, 8).map(c => ({ ...c, description: `Published by ${org}, whose own site ${domain} links to it and which names ${domain} back (the maker)` }));
        DOMAIN_CACHE.set(domain, { at: Date.now(), found: ordered });
        return ordered.slice(0, limit);
      }
    }
    return [];
  } finally {
    clearTimeout(timer);
  }
}
