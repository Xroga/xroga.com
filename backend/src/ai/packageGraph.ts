/**
 * What the packages of a build bring with them: the packages behind them, read from the public graph of deps.dev and
 * looked up in OSV's list in one request, and the licences the build takes on. Only package names and versions are sent.
 */
import type { PackageKind } from './packagesAdded.js';
import { HAS_TREE, packageTree, treeLicence } from './packageTree.js';

/** What OSV calls each list. */
export const ECOSYSTEM: Record<PackageKind, string> = { npm: 'npm', pypi: 'PyPI', go: 'Go', cargo: 'crates.io', rubygems: 'RubyGems', packagist: 'Packagist', nuget: 'NuGet', maven: 'Maven', pub: 'Pub', hex: 'Hex', swift: 'SwiftURL', julia: 'Julia', cran: 'CRAN', conan: 'ConanCenter', cocoapods: 'CocoaPods', conda: 'conda-forge' };

export interface FoundPackage { kind: PackageKind; name: string; version: string; /** Used only while building. */ dev?: boolean; /** Already to be changed, so what it brings will change too. */ skip?: boolean }
export interface NestedProblem { name: string; version: string; by: string; kind: PackageKind; id: string; summary: string; fixed?: string; malicious: boolean }
interface Node { kind: PackageKind; name: string; version: string; by: string }
interface Advisory { id: string; summary?: string; withdrawn?: string; aliases?: string[]; database_specific?: { severity?: string }; affected?: unknown }

const KEEP_MS = 3_600_000, MOST_KEPT = 2_000, MOST_NODES = 1_000, MOST_READ = 40;
const kept = new Map<string, { at: number; value: unknown }>();
export async function remembered<T>(key: string, read: () => Promise<T | undefined>): Promise<T | undefined> {
  const known = kept.get(key);
  if (known && Date.now() - known.at < KEEP_MS) return known.value as T;
  const value = await read().catch(() => undefined);
  if (value !== undefined) { kept.delete(key); kept.set(key, { at: Date.now(), value }); if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!); }
  return value;
}
export const forgetGraph = () => kept.clear();

/** Ten at a time: quick, without leaning on services that are free to use. */
export async function each<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(10, items.length) }, async () => { for (let at = next++; at < items.length; at = next++) out[at] = await run(items[at]!); }));
  return out;
}

const address = (item: FoundPackage) => `https://api.deps.dev/v3/systems/${item.kind}/packages/${encodeURIComponent(item.name)}/versions/${encodeURIComponent((item.kind === 'go' ? 'v' : '') + item.version)}`;

/** That service does not know these. Dart and Elixir are read from their own lists; for the others what they bring along stays unread and is said to be so. */
const UNKNOWN_THERE = new Set<PackageKind>(['pub', 'hex', 'swift', 'julia', 'cran', 'conan', 'cocoapods', 'conda']);

/** Everything a package brings, or undefined when that could not be read whole. */
const graph = (item: FoundPackage, get: typeof fetch, signal: AbortSignal) => remembered(`graph ${item.kind} ${item.name} ${item.version}`, async () => {
  const response = await get(`${address(item)}:dependencies`, { signal, redirect: 'error' });
  if (!response.ok) return;
  const { nodes, error } = (await response.json()) as { nodes?: Array<{ versionKey?: { name?: string; version?: string }; relation?: string }>; error?: string };
  if (!nodes || error) return;
  return nodes.flatMap((node) => (node.relation !== 'SELF' && node.versionKey?.name && node.versionKey.version ? [{ name: node.versionKey.name, version: node.versionKey.version }] : []));
});

/** go.mod names everything it brings along itself, so Go needs no second look. */
export async function nestedProblems(found: readonly FoundPackage[], get: typeof fetch, signal: AbortSignal, mendedIn: (advisory: never, name: string, version: string) => string | undefined): Promise<{ problems: NestedProblem[]; checked: number; unread: string[]; more?: number }> {
  const wanted = found.filter((item) => !item.dev && !item.skip && item.kind !== 'go'), unread: string[] = [], nodes = new Map<string, Node>();
  const direct = new Set(found.map((item) => `${item.kind} ${item.name.toLowerCase()}`));
  const graphs = await each(wanted, async (item) => (UNKNOWN_THERE.has(item.kind) ? undefined : graph(item, get, signal)));
  wanted.forEach((item, i) => {
    if (!graphs[i]) { if (!HAS_TREE.has(item.kind)) unread.push(item.name); return; }
    for (const node of graphs[i]!) { const key = `${item.kind} ${node.name} ${node.version}`; if (!direct.has(`${item.kind} ${node.name.toLowerCase()}`) && !nodes.has(key)) nodes.set(key, { ...node, kind: item.kind, by: item.name }); }
  });
  await Promise.all([...HAS_TREE].map(async (kind) => {
    const own = wanted.filter((item) => item.kind === kind);
    if (!own.length) return;
    const tree = await packageTree(kind, own, get, signal);
    unread.push(...tree.unread);
    for (const node of tree.nodes) nodes.set(`${kind} ${node.name} ${node.version}`, { ...node, kind });
  }));
  const all = [...nodes.values()].slice(0, MOST_NODES);
  if (!all.length) return { problems: [], checked: 0, unread };
  const listed = await remembered(`batch ${all.map((node) => `${node.kind} ${node.name}@${node.version}`).sort().join(' ')}`, async () => {
    const response = await get('https://api.osv.dev/v1/querybatch', { method: 'POST', signal, redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ queries: all.map((node) => ({ version: node.version, package: { name: node.name, ecosystem: ECOSYSTEM[node.kind] } })) }) });
    if (!response.ok) return;
    const { results } = (await response.json()) as { results?: Array<{ vulns?: Array<{ id: string }> }> };
    return results?.length === all.length ? all.map((node, i) => ({ node, ids: (results[i]?.vulns ?? []).map((one) => one.id) })) : undefined;
  });
  if (!listed) return { problems: [], checked: 0, unread: wanted.map((item) => item.name) };
  const hits = listed.flatMap(({ node, ids }) => ids.map((id) => ({ node, id }))), ids = [...new Set(hits.map((hit) => hit.id))].sort((a, b) => Number(b.startsWith('MAL-')) - Number(a.startsWith('MAL-')));
  const read = new Map<string, Advisory | undefined>();
  await each(ids.slice(0, MOST_READ), async (id) => { read.set(id, await remembered(`advisory ${id}`, async () => { const response = await get(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`, { signal, redirect: 'error' }); return response.ok ? ((await response.json()) as Advisory) : undefined; })); });
  const problems: NestedProblem[] = [], said = new Set<string>();
  for (const { node, id } of hits) {
    const advisory = read.get(id), malicious = id.startsWith('MAL-');
    if (!malicious && (!advisory || advisory.withdrawn || !/^(?:HIGH|CRITICAL)$/i.test(advisory.database_specific?.severity ?? ''))) continue;
    const names = [id, ...(advisory?.aliases ?? [])].map((name) => `${node.name}@${node.version} ${name}`);
    if (names.some((name) => said.has(name))) continue;
    names.forEach((name) => said.add(name));
    problems.push({ ...node, id, malicious, summary: (advisory?.summary ?? '').replace(/[\r\n`]+/g, ' ').slice(0, 140), fixed: advisory && mendedIn(advisory as never, node.name, node.version) });
  }
  return { problems, checked: all.length, unread, more: Math.max(0, ids.length - MOST_READ) };
}

/** Licences that ask something of the person who publishes an app, in words they can act on. */
const TERMS: ReadonlyArray<[RegExp, string]> = [
  [/^(?:AGPL|SSPL|OSL|CPAL|EUPL|RPL)/i, 'asks you to give everyone who uses the app, also over the internet, its whole source'],
  [/^GPL/i, 'asks you to publish the source of an app you hand out with it'],
  [/NC-|NonCommercial|Noncommercial|^CC-BY-NC/i, 'does not allow commercial use'],
  [/^(?:BUSL|Elastic|Commons-Clause|FSL|PolyForm)/i, 'limits what kind of business may use it'],
  [/^(?:UNLICENSED|SEE LICENSE|non-standard)/i, 'has terms of its own, so read them before you publish'],
];
/** What a licence text asks, or nothing. Of several to choose from, the freest counts. */
export function licenceTerms(licence: string): string | undefined {
  const ask = (one: string) => TERMS.find(([re]) => re.test(one.trim()))?.[1];
  const choices = licence.replace(/[()]/g, '').split(/\s+OR\s+/i).map((choice) => choice.split(/\s+AND\s+/i).map(ask).find(Boolean));
  return choices.every(Boolean) ? choices[0] : undefined;
}
export async function licenceNotes(found: readonly FoundPackage[], get: typeof fetch, signal: AbortSignal): Promise<string[]> {
  const read = await each(found.filter((item) => !item.dev && item.kind !== 'packagist' && (HAS_TREE.has(item.kind) || !UNKNOWN_THERE.has(item.kind))), async (item) => ({ item, licences: await remembered(`licence ${item.kind} ${item.name} ${item.version}`, async () => {
    if (HAS_TREE.has(item.kind)) return treeLicence(item, get, signal);
    const response = await get(address(item), { signal, redirect: 'error' });
    return response.ok ? (((await response.json()) as { licenses?: string[] }).licenses ?? []) : undefined;
  }) }));
  return read.flatMap(({ item, licences }) => { const text = licences?.map(String).join(' AND '), asks = text && licenceTerms(text); return asks ? [`${item.name} (${text === 'non-standard' ? 'own licence' : text!.slice(0, 60)}) ${asks}`] : []; });
}
