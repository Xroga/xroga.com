// The site operations roadmap: for about 130 web apps, what their own internal API offers (from FSB's catalog, MIT, which imported OpenTabs' plugin metadata, MIT: see
// scripts/build-siteops-index.mjs). It is guidance for the agent on the page it is already on: which reads exist (list records, search, get one item), what they take, and
// where the plugin's code called, so the agent can confirm the real call in the page's own network traffic and read the data in one same-site request instead of paging through
// the screen. It grants nothing: a read is the person's own session through the same-site fetch (secrets hidden), a write is never made from the roadmap and is done on the
// screen with the usual approval, and every line is unverified third-party text.
interface AppRow {
  h: string[];
  b?: string[];
  o: Array<[name: string, description: string, effect: 'read' | 'write', params: string, hint: string]>;
}
interface Index {
  repo: string;
  sha: string;
  count: number;
  apps: Record<string, AppRow>;
}

let loaded: Promise<Index> | undefined;
let loadedMore: Promise<Index | undefined> | undefined;
async function load(): Promise<Index> {
  loaded ??= import('./data/siteops-index.json').then(m => (m as unknown as { default: Index }).default);
  return loaded;
}
/** Tests give the roadmap from memory. */
export function setSiteOpsIndex(index: Index | undefined): void {
  loaded = index ? Promise.resolve(index) : undefined;
  loadedMore = index ? Promise.resolve(undefined) : undefined;
}
/** The second roadmap: the commands of OpenCLI's site adapters (Apache-2.0), same shape, built by scripts/build-opencli-ops-index.mjs. */
async function loadMore(): Promise<Index | undefined> {
  loadedMore ??= import('./data/opencli-ops-index.json').then(m => (m as unknown as { default: Index }).default).catch(() => undefined);
  return loadedMore;
}

export interface SiteOps {
  app: string;
  hosts: string[];
  bases: string[];
  reads: AppRow['o'];
  writes: AppRow['o'];
}

const stripWww = (h: string) => h.toLowerCase().replace(/^www\./, '');

/** The roadmap of the app a page belongs to, by host: the app's own host or any of its subdomains. */
export async function siteOpsFor(url: string): Promise<SiteOps | undefined> {
  let host: string;
  try { host = stripWww(new URL(url).hostname); } catch { return undefined; }
  const pick = (index: Index | undefined) => {
    let best: { app: string; row: AppRow; score: number } | undefined;
    for (const [app, row] of Object.entries(index?.apps ?? {})) {
      for (const h0 of row.h) {
        const h = stripWww(h0);
        if (host === h || host.endsWith(`.${h}`)) {
          const score = h.length;
          if (!best || score > best.score) best = { app, row, score };
        }
      }
    }
    return best;
  };
  const first = pick(await load());
  const more = pick(await loadMore());
  if (!first && !more) return undefined;
  // both roadmaps can know the same app: keep the first one's operations and add the other's that it lacks (by name)
  const ops = [...(first?.row.o ?? [])];
  const names = new Set(ops.map(o => o[0].toLowerCase()));
  for (const o of more?.row.o ?? []) if (!names.has(o[0].toLowerCase())) ops.push(o);
  const main = first ?? more!;
  const hosts = [...new Set([...(first?.row.h ?? []), ...(more?.row.h ?? [])])];
  return { app: main.app, hosts, bases: main.row.b ?? [], reads: ops.filter(o => o[2] === 'read'), writes: ops.filter(o => o[2] === 'write') };
}

export function renderSiteOps(s: SiteOps, host: string): string {
  const line = (o: AppRow['o'][number]) => `- ${o[0]}${o[3] ? `(${o[3]})` : '()'}: ${o[1]}${o[4] ? ` [call seen in its plugin: ${o[4]}]` : ''}`;
  const reads = s.reads.slice(0, 60).map(line);
  return [
    `Known in-session API of ${s.app} (${s.hosts.join(', ')}), unverified guidance from a public plugin catalog (parameters marked * are required)${s.bases.length ? `; base paths its plugin names: ${s.bases.join(', ')}` : ''}.`,
    `How to use it on ${host}: the page already signs the person in, so a read can be one same-site GET (diagnostics with kind fetch and a path) instead of paging through the screen. Confirm the real path first in the page's own traffic (diagnostics with kind endpoints, or repeat the action and read kind network), since a path below is only a hint and sites change. Only reads are made this way; anything that changes data is done on the screen through the usual approval, never from this list.`,
    `Reads (${s.reads.length}):`,
    ...reads,
    ...(s.reads.length > reads.length ? [`- … ${s.reads.length - reads.length} more`] : []),
    ...(s.writes.length ? [`Changes (${s.writes.length}, listed so you know they exist; do these on the screen with approval): ${s.writes.slice(0, 40).map(o => o[0]).join(', ')}`] : []),
  ].join('\n');
}
