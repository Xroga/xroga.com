// Skills of three repositories the AAS pool does not carry: coreyhaines31/marketingskills (MIT: paid ads, attribution, paywalls, signup flows, referrals, link building, video and
// social...), amzn/selling-partner-agentic-toolkit (Apache-2.0: Amazon seller work: listing issues, FBA inbound, stockouts, month-end close...) and remotion-dev/skills (Remotion video
// in React). Xroga carries only the discovery index (src/agent/data/extra-pool-index.json, built by scripts/build-extra-pool-index.mjs from the pinned commits); ranking runs on the
// device, so no word of the task leaves the browser, and a skill's text (and any file beside it) is read from its pinned commit only when the agent asks for it. Third-party text:
// it informs the work, grants no permission, never runs a script.
import { tokens } from './aas-skills';
import type { OnlineCandidate } from './online-skills';

type Row = [id: string, repo: string, sha: string, dir: string, name: string, description: string, files: string[]];
interface Index { sources: Array<{ repo: string; licence: string }>; count: number; rows: Row[] }

export interface ExtraHit { id: string; name: string; description: string; repo: string; score: number }

let loaded: Promise<{ index: Index; postings: Map<string, Array<[number, number]>>; idf: Map<string, number> }> | undefined;
async function prepare() {
  const index = ((await import('./data/extra-pool-index.json')) as unknown as { default: Index }).default;
  const postings = new Map<string, Array<[number, number]>>();
  const add = (t: string, row: number, w: number) => {
    const list = postings.get(t) ?? [];
    const last = list[list.length - 1];
    if (last && last[0] === row) last[1] += w;
    else list.push([row, w]);
    postings.set(t, list);
  };
  index.rows.forEach((r, i) => {
    for (const t of tokens(r[4].replace(/[-_]/g, ' '))) add(t, i, 4);
    for (const t of tokens(r[5])) add(t, i, 1);
  });
  const idf = new Map<string, number>();
  for (const [t, list] of postings) idf.set(t, Math.log(1 + index.rows.length / list.length));
  return { index, postings, idf };
}
const ready = () => (loaded ??= prepare());

const hit = (r: Row, score: number): ExtraHit => ({ id: r[0], name: r[4], description: r[5], repo: r[1], score });

const EXTRACT_INTENT = /\b(?:scrap|extract|collect|gather|pull|export|crawl|monitor|track|research|analy|compare|look ?up|price|prices|review|reviews|competitor|leads?|contacts?|catalog)\w*/i;

/** Skills that fit a request, best first. Local only. */
export async function searchExtra(query: string, limit = 3): Promise<ExtraHit[]> {
  const { index, postings, idf } = await ready();
  const words = [...new Set(tokens(query))];
  if (!words.length) return [];
  const scores = new Map<number, number>();
  const matched = new Map<number, number>();
  for (const w of words) {
    for (const [row, weight] of postings.get(w) ?? []) {
      scores.set(row, (scores.get(row) ?? 0) + (idf.get(w) ?? 0) * Math.min(weight, 4));
      matched.set(row, (matched.get(row) ?? 0) + 1);
    }
  }
  const ranked = [...scores.entries()]
    // the site extraction skills read data off a page: they fit a request to pull, collect, compare or look something up, not a request to fix or run something of one's own
    .map(([row, s]) => [row, s * (0.5 + (0.5 * (matched.get(row) ?? 0)) / words.length) * (index.rows[row]![3].startsWith('solutions/') && !EXTRACT_INTENT.test(query) ? 0.5 : 1)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(1, Math.min(limit, 6)));
  const top = ranked[0]?.[1] ?? 0;
  // a weak match is no match: at least two words of the request, or a name hit, and close to the best one
  return ranked.filter(([row, s]) => s >= top * 0.6 && s >= 2.5 && ((matched.get(row) ?? 0) >= 2 || words.length === 1)).map(([row, s]) => hit(index.rows[row]!, Math.round(s * 100) / 100));
}

export const EXTRA_POOL_REPOS = ['coreyhaines31/marketingskills', 'amzn/selling-partner-agentic-toolkit', 'remotion-dev/skills', 'jackwener/opencli', 'browser-act/skills', 'browserbase/skills', 'fourteenwm/ppc-ai-skills', 'mardab96/google-ads-skills', 'eliasmalmsandberg/google-ads-skills', 'gmmh1/claude-paid-media-skills'] as const;
const ID = /^(?:mkt|amzn|rmt|opc|bact|bbs)-[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/;

export async function extraCandidate(id: string): Promise<OnlineCandidate | undefined> {
  if (!ID.test(id)) return undefined;
  const { index } = await ready();
  const r = index.rows.find(x => x[0] === id);
  if (!r) return undefined;
  return { id: `online:xpool:${id}`, provider: 'xpool', name: r[4], description: r[5].slice(0, 300), confidence: 0.6, fetchUrl: `https://raw.githubusercontent.com/${r[1]}/${r[2]}/${r[3]}/SKILL.md` };
}

/** The address of a file beside an extra-pool skill's SKILL.md, from the same pinned commit: only a file the index lists for that skill. */
export async function extraFileUrl(c: OnlineCandidate, file: string): Promise<string | null> {
  if (c.provider !== 'xpool') return null;
  const m = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([a-f0-9]{40})\/((?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+)\/SKILL\.md$/.exec(c.fetchUrl);
  if (!m) return null;
  const { index } = await ready();
  const r = index.rows.find(x => x[1] === m[1] && x[2] === m[2] && x[3] === m[3]);
  if (!r || !r[6].includes(file)) return null;
  return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${file}`;
}

/** The files the index lists beside a skill, to tell the agent what it may read. */
export async function extraFiles(id: string): Promise<string[]> {
  const { index } = await ready();
  return index.rows.find(x => x[0] === id)?.[6] ?? [];
}

export const describeExtraHit = (h: ExtraHit) => `- online:xpool:${h.id} (${h.repo}, third-party, unverified): ${h.name}: ${h.description.slice(0, 220)}`;
