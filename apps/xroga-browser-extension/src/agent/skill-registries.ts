// Two public skill registries, optional like the other online providers (the person turned online discovery on): only a few lowercase keywords leave the browser, and everything that
// comes back is untrusted text that grants no permission and never runs.
//  - skills.sh (the registry behind vercel-labs/skills, MIT): GET /api/search?q=<words> returns {skills:[{id:"owner/repo/skill",source,name,installs}]}, ranked by installs, and every word
//    must match; GET /api/download/<owner>/<repo>/<skill> returns {files:[{path,contents}], hash}: the SKILL.md and the reference files beside it. One provider therefore reaches every
//    public skill repository (marketing, e-commerce, video, cloud, design...) without Xroga carrying any of them.
//  - browse.sh (Browserbase's open catalog, read through its public JSON): GET /api/skills?q=<word> returns site skills ({hostname, task, slug, title, description, recommendedMethod:
//    api|fetch|browser|hybrid, installCount, verified}), and GET /api/skills/<hostname>/<task> returns the skill's `skillMd`. Skills there are per site and task, with the method that works.
// The client logic (search each word when the whole phrase finds little, rank by installs, safe ids) follows the ideas of those CLIs; it is written fresh.
import { parseSkillMd } from './skill-md';
import type { OnlineCandidate, OnlineProvider } from './online-skills';
import type { FetchLike } from './well-known-skills';

const TIMEOUT_MS = 8000;
const MAX_BODY = 2 * 1024 * 1024;
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,60})$/;
const SKILL_ID = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,100})$/;
const HOST = /^[a-z0-9](?:[a-z0-9.-]{0,100})$/;
const TASK = /^[a-z0-9](?:[a-z0-9-]{0,100})$/;

async function getJson(fetchImpl: FetchLike, url: string): Promise<{ ok: true; json: unknown } | { ok: false; status?: number }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetchImpl(url, { signal: ctl.signal, credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json' } });
    if (!r.ok) return { ok: false, status: r.status };
    const bytes = await r.arrayBuffer();
    if (bytes.byteLength > MAX_BODY) return { ok: false };
    return { ok: true, json: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false };
  }
  finally {
    clearTimeout(timer);
  }
}

const cooldown = new Map<string, number>();
const COOLDOWN_MS = 10 * 60_000;
export function resetRegistryCooldowns(): void {
  cooldown.clear();
}
const refused = (status: number | undefined) => status === 402 || status === 403 || status === 429 || (status !== undefined && status >= 500);

/** The words worth searching: the longest first, no repeats, at most five. */
export function searchTerms(keywords: string): string[] {
  return [...new Set(keywords.split(/\s+/).filter(w => w.length >= 3))].sort((a, b) => b.length - a.length).slice(0, 5);
}

const confidenceOf = (installs: number): number => Math.max(0.05, Math.min(1, Math.log10(Math.max(1, installs) + 1) / 6));

/** Runs the whole phrase, and when it finds fewer than `min` skills, each word alone: the registries need every word to match, so one extra word hides a good skill. */
async function searchWithFallback<T extends { key: string; weight: number }>(
  one: (q: string) => Promise<T[] | undefined>,
  keywords: string,
  min: number,
): Promise<T[] | undefined> {
  const exact = await one(keywords);
  if (exact === undefined) return undefined;
  const terms = searchTerms(keywords);
  if (exact.length >= min || terms.length < 2) return [...exact].sort((a, b) => b.weight - a.weight);
  const parts = await Promise.all(terms.map(t => one(t)));
  const merged = new Map<string, T & { hits: number }>();
  for (const r of exact) merged.set(r.key, { ...r, hits: terms.length });
  for (const list of parts) for (const r of list ?? []) {
    const have = merged.get(r.key);
    if (have) have.hits += 1;
    else merged.set(r.key, { ...r, hits: 1 });
  }
  return [...merged.values()].sort((a, b) => b.hits - a.hits || b.weight - a.weight);
}

interface SkillsShRow { key: string; weight: number; id: string; name: string; installs: number; source: string }

export const SKILLS_SH: OnlineProvider = {
  id: 'skillssh',
  hosts: ['skills.sh'],
  async resolve(keywords, limit, fetchImpl) {
    if (!keywords || (cooldown.get('skillssh') ?? 0) > Date.now()) return [];
    let blocked: number | undefined;
    const wanted = searchTerms(keywords);
    // words of the task in a skill's name or repository count for two points and the installs for their order of magnitude: a niche skill that names the task is not buried under a popular one, and a skill with a few installs does not beat an established one only by its name
    const nameHits = (name: string, source: string) => wanted.filter(w => `${name} ${source}`.toLowerCase().includes(w)).length;
    const one = async (q: string): Promise<SkillsShRow[] | undefined> => {
      const got = await getJson(fetchImpl, `https://skills.sh/api/search?q=${encodeURIComponent(q).slice(0, 200)}`);
      if (!got.ok) { if (refused(got.status)) blocked = got.status; return undefined; }
      const skills = (got.json as { skills?: unknown })?.skills;
      if (!Array.isArray(skills)) return [];
      const out: SkillsShRow[] = [];
      for (const s of skills.slice(0, 100)) {
        const r = s as { id?: unknown; name?: unknown; installs?: unknown; source?: unknown };
        if (typeof r.id !== 'string' || typeof r.name !== 'string') continue;
        const [owner, repo, skill, ...rest] = r.id.split('/');
        if (rest.length || !owner || !repo || !skill || !OWNER.test(owner) || !OWNER.test(repo) || !SKILL_ID.test(skill)) continue;
        out.push({ key: r.id, weight: nameHits(r.name, typeof r.source === 'string' ? r.source : '') * 2 + Math.log10((typeof r.installs === 'number' ? r.installs : 0) + 1), id: r.id, name: r.name, installs: typeof r.installs === 'number' ? r.installs : 0, source: typeof r.source === 'string' ? r.source : `${owner}/${repo}` });
      }
      return out;
    };
    const rows = await searchWithFallback(one, keywords, 10);
    if (rows === undefined) { if (blocked) cooldown.set('skillssh', Date.now() + COOLDOWN_MS); return []; }
    return rows.slice(0, Math.min(Math.max(limit, 1), 5)).map(r => ({
      id: `online:skillssh:${r.id}`,
      provider: 'skillssh',
      name: r.name.slice(0, 80),
      description: `${r.source}: ${r.installs.toLocaleString('en-US')} installs on skills.sh`,
      confidence: confidenceOf(r.installs),
      fetchUrl: `https://skills.sh/api/download/${r.id}`,
    }));
  },
};

interface BrowseRow { key: string; weight: number; hostname: string; task: string; title: string; description: string; method: string; installs: number; verified: boolean }

export const BROWSE_SH: OnlineProvider = {
  id: 'browsesh',
  hosts: ['browse.sh'],
  async resolve(keywords, limit, fetchImpl) {
    if (!keywords || (cooldown.get('browsesh') ?? 0) > Date.now()) return [];
    let blocked: number | undefined;
    const one = async (q: string): Promise<BrowseRow[] | undefined> => {
      const got = await getJson(fetchImpl, `https://browse.sh/api/skills?q=${encodeURIComponent(q).slice(0, 100)}`);
      if (!got.ok) { if (refused(got.status)) blocked = got.status; return undefined; }
      const skills = (got.json as { skills?: unknown })?.skills;
      if (!Array.isArray(skills)) return [];
      const out: BrowseRow[] = [];
      for (const s of skills.slice(0, 50)) {
        const r = s as { hostname?: unknown; task?: unknown; title?: unknown; description?: unknown; recommendedMethod?: unknown; installCount?: unknown; verified?: unknown; name?: unknown };
        if (typeof r.hostname !== 'string' || typeof r.task !== 'string' || !HOST.test(r.hostname) || !TASK.test(r.task)) continue;
        out.push({
          key: `${r.hostname}/${r.task}`,
          weight: (typeof r.installCount === 'number' ? r.installCount : 0) + (r.verified === true ? 25 : 0),
          hostname: r.hostname,
          task: r.task,
          title: typeof r.title === 'string' ? r.title : typeof r.name === 'string' ? r.name : r.task,
          description: typeof r.description === 'string' ? r.description : '',
          method: typeof r.recommendedMethod === 'string' ? r.recommendedMethod : '',
          installs: typeof r.installCount === 'number' ? r.installCount : 0,
          verified: r.verified === true,
        });
      }
      return out;
    };
    // a site skill is found by a word of its name or site: each word alone, all merged
    const terms = searchTerms(keywords);
    const lists = await Promise.all((terms.length ? terms : [keywords]).map(t => one(t)));
    if (lists.every(l => l === undefined)) { if (blocked) cooldown.set('browsesh', Date.now() + COOLDOWN_MS); return []; }
    const merged = new Map<string, BrowseRow & { hits: number }>();
    for (const list of lists) for (const r of list ?? []) {
      const have = merged.get(r.key);
      if (have) have.hits += 1;
      else merged.set(r.key, { ...r, hits: 1 });
    }
    const ranked = [...merged.values()].sort((a, b) => b.hits - a.hits || b.weight - a.weight);
    return ranked.slice(0, Math.min(Math.max(limit, 1), 5)).map(r => ({
      id: `online:browsesh:${r.hostname}/${r.task}`,
      provider: 'browsesh',
      name: `${r.hostname}: ${r.title}`.slice(0, 80),
      description: `${r.description.slice(0, 300)}${r.method ? ` (method: ${r.method}${r.verified ? ', verified' : ''})` : ''}`,
      confidence: Math.min(1, 0.3 + r.hits * 0.2 + confidenceOf(r.installs) * 0.3),
      fetchUrl: `https://browse.sh/api/skills/${r.hostname}/${r.task}`,
    }));
  },
};

/** All registries at once; every failure is an empty list. Results are merged, best first, the same skill once. */
export async function resolveRegistries(keywords: string, limit: number, fetchImpl: FetchLike, providers: readonly OnlineProvider[]): Promise<OnlineCandidate[]> {
  const lists = await Promise.all(providers.map(p => p.resolve(keywords, limit, fetchImpl).catch(() => [] as OnlineCandidate[])));
  const seen = new Set<string>();
  const out: OnlineCandidate[] = [];
  const longest = Math.max(0, ...lists.map(l => l.length));
  // interleave so one registry does not crowd out the others
  for (let i = 0; i < longest; i++) for (const l of lists) {
    const c = l[i];
    if (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
  }
  return out.slice(0, Math.max(limit, 1) + 2);
}

/** The SKILL.md body of a registry candidate, or its file by path when the skill points to one. Untrusted. */
export async function loadRegistryCandidate(c: OnlineCandidate, fetchImpl: FetchLike, file?: string): Promise<OnlineCandidate | null> {
  let u: URL;
  try { u = new URL(c.fetchUrl); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (c.provider === 'skillssh') {
    if (u.hostname !== 'skills.sh' || !/^\/api\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(u.pathname)) return null;
    const got = await getJson(fetchImpl, c.fetchUrl);
    if (!got.ok) return null;
    const files = (got.json as { files?: unknown })?.files;
    if (!Array.isArray(files)) return null;
    const list = files.filter((f): f is { path: string; contents: string } => !!f && typeof (f as { path?: unknown }).path === 'string' && typeof (f as { contents?: unknown }).contents === 'string');
    if (file) {
      const hit = list.find(f => f.path === file);
      return hit ? { ...c, text: hit.contents.slice(0, 60_000) } : null;
    }
    const skill = list.find(f => f.path === 'SKILL.md') ?? list.find(f => /(^|\/)SKILL\.md$/.test(f.path));
    if (!skill) return null;
    const parsed = parseSkillMd(skill.contents, { lenient: true });
    const others = list.filter(f => f !== skill && !/^evals\//.test(f.path)).map(f => f.path);
    const body = parsed.ok ? parsed.skill.body : skill.contents.slice(0, 60_000);
    return { ...c, text: `${body}${others.length ? `\n\nFiles beside this skill (read one with read_skill id and file): ${others.slice(0, 40).join(', ')}` : ''}` };
  }
  if (c.provider === 'browsesh') {
    if (u.hostname !== 'browse.sh' || !/^\/api\/skills\/[a-z0-9.-]+\/[a-z0-9-]+$/.test(u.pathname)) return null;
    if (file) return null;
    const got = await getJson(fetchImpl, c.fetchUrl);
    if (!got.ok) return null;
    const md = (got.json as { skillMd?: unknown })?.skillMd;
    if (typeof md !== 'string' || !md.trim()) return null;
    const parsed = parseSkillMd(md, { lenient: true });
    return { ...c, text: parsed.ok ? parsed.skill.body : md.slice(0, 60_000) };
  }
  return null;
}
