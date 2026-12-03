// The vendor's own skills. A product's makers often publish a skill for AI agents in their own GitHub repository (supabase/agent-skills holds the Supabase
// skill, cloudflare/skills the Cloudflare one, stripe/ai the Stripe one). When a task is about a product, the best method is the one its makers wrote, so this
// finds that repository and offers its skills, ranked against the request. Everything it returns is third-party text: unverified, never a permission, never a
// change to the task. The lookups go through whatever fetch the run is given (in the extension: the Xroga backend's public read, since the extension's own
// pages may only reach the Xroga API and raw.githubusercontent.com).
import type { FetchLike } from './well-known-skills';
import type { OnlineCandidate } from './online-skills';

export const VENDOR_PROVIDER = 'vendor';
const ORG = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/;
/** Where makers keep them, in the order tried: their `agent-skills` repository, a `skills` one, an `ai` one. */
export const VENDOR_REPOS = ['agent-skills', 'skills', 'ai'] as const;
/** Owners tried for a product: its own name, then the "-labs" account some makers use for experiments (vercel-labs). */
export const vendorOwners = (vendor: string): string[] => [vendor, `${vendor}-labs`];
/** What was found for a product, kept for a few hours: a product with no repository is not asked about again and again. */
const CACHE_MS = 6 * 3_600_000;
const cache = new Map<string, { at: number; found: OnlineCandidate[] }>();
export function clearVendorCache(): void { cache.clear(); }

/** The product a host belongs to, as its registrable name: dash.cloudflare.com and cloudflare.com give "cloudflare"; docs.example.co.uk gives "example". */
export function vendorOfHost(host: string): string | undefined {
  const labels = host.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (labels.length < 2 || /^\d+$/.test(labels.at(-1)!)) return undefined;
  const second = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu']);
  const name = labels.length >= 3 && second.has(labels.at(-2)!) && labels.at(-1)!.length === 2 ? labels.at(-3)! : labels.at(-2)!;
  return ORG.test(name) && !['localhost', 'example', 'test'].includes(name) ? name : undefined;
}

/** Products a request is about, from the names of the skills that fit it: a word that begins at least two of the top skills' names is a product ("supabase-…" x3). */
export function vendorsFromSkillIds(ids: readonly string[]): string[] {
  const count = new Map<string, number>();
  for (const id of ids.slice(0, 6)) {
    const first = id.toLowerCase().split(/[-_.]/)[0] ?? '';
    if (first.length >= 3 && ORG.test(first)) count.set(first, (count.get(first) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{3,}/g) ?? []);

/** How well a skill's folder name and path fit the request: shared words, and a folder named after the product counts most. */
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

/** The skills in one vendor's repository, best fit for the request first. At most `limit`; none when there is no such repository. */
export async function vendorSkills(vendor: string, request: string, fetchImpl: FetchLike, limit = 3, timeoutMs = 4_000): Promise<OnlineCandidate[]> {
  if (!ORG.test(vendor)) return [];
  const hit = cache.get(vendor);
  // A cached list is put in order again for this request.
  const rerank = (found: OnlineCandidate[]) => [...found].sort((a, b) => rankVendorSkill(vendor, b.fetchUrl, request) - rankVendorSkill(vendor, a.fetchUrl, request));
  if (hit && Date.now() - hit.at < CACHE_MS) return rerank(hit.found).slice(0, limit);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const remember = (found: OnlineCandidate[]) => { cache.set(vendor, { at: Date.now(), found }); return found.slice(0, limit); };
  try {
    for (const owner of vendorOwners(vendor)) {
      for (const repo of VENDOR_REPOS) {
        if (ctl.signal.aborted) return [];
        const tree = (await readJson(fetchImpl, `https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`, ctl.signal)) as { tree?: TreeEntry[] } | null;
        let paths = (tree?.tree ?? []).filter(e => e.type === 'blob' && typeof e.path === 'string' && /(?:^|\/)SKILL\.md$/i.test(e.path)).map(e => e.path!).slice(0, 300);
        // The API refused (its anonymous allowance is small): the usual place of the main skill is read by address instead, which has no such limit.
        if (!paths.length && !tree) {
          const guess = `skills/${vendor}/SKILL.md`;
          try {
            const r = await fetchImpl(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${guess}`, { signal: ctl.signal, credentials: 'omit', redirect: 'error', headers: { accept: 'text/plain' } });
            if (r.ok) paths = [guess];
          } catch { /* not there */ }
        }
        if (!paths.length) continue;
        return remember(paths
          .map(path => ({ path, score: rankVendorSkill(vendor, path, request) }))
          .sort((a, b) => b.score - a.score || a.path.length - b.path.length)
          .map(({ path, score }, index): OnlineCandidate => {
            const dir = path.replace(/\/SKILL\.md$/i, '').split('/').pop() ?? path;
            return {
              id: `online:${VENDOR_PROVIDER}:${owner}/${repo}/${path.replace(/\/SKILL\.md$/i, '')}`,
              provider: VENDOR_PROVIDER,
              name: dir,
              description: `Published by ${owner} in its own repository ${owner}/${repo}`,
              confidence: Math.min(0.95, 0.6 + score * 0.08 - index * 0.02),
              fetchUrl: `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${path}`,
            };
          })
          .slice(0, 8));
      }
    }
    return remember([]);
  } finally {
    clearTimeout(timer);
  }
}

/** A vendor skill's file must be a SKILL.md in the named repository of the named owner, on GitHub's raw host. */
export function isVendorSkillUrl(url: URL): boolean {
  return url.protocol === 'https:' && url.hostname === 'raw.githubusercontent.com' && !url.username && !url.password
    && /^\/[a-z0-9-]{1,39}\/(?:agent-skills|skills|ai)\/(?:HEAD|[a-f0-9]{40})\/(?:[A-Za-z0-9._-]+\/)*SKILL\.md$/i.test(url.pathname);
}
