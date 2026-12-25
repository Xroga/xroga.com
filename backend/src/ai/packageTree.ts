/**
 * What packages of Dart and Elixir bring along. The public graph that knows the other languages does not know these, so
 * their own lists are read step by step. Both install one version of each package: the newest that everyone who asks for
 * it can live with. Only package names are sent.
 */
import { each, remembered, type FoundPackage } from './packageGraph.js';
import type { PackageKind } from './packagesAdded.js';
import { meets, newestFirst } from './packageVersions.js';

/** Enough for a large app; past it the rest is said to be unread. */
const MOST = 150;
export const HAS_TREE = new Set<PackageKind>(['pub', 'hex']);
type Needs = Record<string, string>;
export interface TreeNode { name: string; version: string; by: string }

const json = async (url: string, get: typeof fetch, signal: AbortSignal) => { const response = await get(url, { signal, redirect: 'error' }); return response.ok ? ((await response.json()) as unknown) : undefined; };

/** Every version of a Dart package with what it needs, or of an Elixir package without it: that is asked for one version at a time. */
const versions = (kind: PackageKind, name: string, get: typeof fetch, signal: AbortSignal) => remembered(`tree ${kind} ${name}`, async () => {
  if (kind === 'hex') {
    const read = (await json(`https://hex.pm/api/packages/${name}`, get, signal)) as { releases?: Array<{ version: string }>; retirements?: Record<string, unknown> } | undefined;
    return read?.releases?.filter((one) => !read.retirements?.[one.version]).map((one) => ({ version: one.version, needs: undefined as Needs | undefined }));
  }
  const read = (await json(`https://pub.dev/api/packages/${name}`, get, signal)) as { versions?: Array<{ version: string; retracted?: boolean; pubspec?: { dependencies?: Record<string, unknown> | null } }> } | undefined;
  // What comes from the Flutter kit, a folder or a repository is written as more than one line and is not on this list.
  return read?.versions?.filter((one) => !one.retracted).map((one) => ({ version: one.version, needs: Object.fromEntries(Object.entries(one.pubspec?.dependencies ?? {}).flatMap(([key, wants]) => (typeof wants === 'string' ? [[key, wants === 'any' ? '' : wants]] : wants === null ? [[key, '']] : []))) as Needs | undefined }));
});
const needsOf = async (kind: PackageKind, name: string, version: string, get: typeof fetch, signal: AbortSignal): Promise<Needs | undefined> => {
  if (kind === 'pub') return (await versions(kind, name, get, signal))?.find((one) => one.version === version)?.needs;
  return remembered(`needs ${name} ${version}`, async () => {
    const read = (await json(`https://hex.pm/api/packages/${name}/releases/${encodeURIComponent(version)}`, get, signal)) as { requirements?: Record<string, { optional?: boolean; requirement?: string }> } | undefined;
    return read?.requirements && Object.fromEntries(Object.entries(read.requirements).flatMap(([key, one]) => (one.optional ? [] : [[key, (one.requirement ?? '').replace(/\s+and\s+/g, ', ').replace(/\s+or\s+/g, ' || ')]])));
  });
};

/** The packages behind these, each with the one that asked for it first, and the asked ones whose tree was not read whole. */
export async function packageTree(kind: PackageKind, asked: readonly FoundPackage[], get: typeof fetch, signal: AbortSignal): Promise<{ nodes: TreeNode[]; unread: string[] }> {
  const nodes = new Map<string, TreeNode>(), unread = new Set<string>(), wants = new Map<string, string[]>(), direct = new Set(asked.map((item) => item.name));
  let level: TreeNode[] = asked.map((item) => ({ name: item.name, version: item.version, by: item.name }));
  while (level.length) {
    const next = new Map<string, string>();
    await each(level, async (node) => {
      const needs = await needsOf(kind, node.name, node.version, get, signal).catch(() => undefined);
      if (!needs) { unread.add(node.by); return; }
      for (const [name, want] of Object.entries(needs)) {
        if (!/^\w+$/.test(name)) continue;
        wants.set(name, [...(wants.get(name) ?? []), want]);
        if (!direct.has(name) && !nodes.has(name) && !next.has(name)) next.set(name, node.by);
      }
    });
    const found = await each([...next].slice(0, Math.max(0, MOST - nodes.size)), async ([name, by]) => {
      const all = await versions(kind, name, get, signal).catch(() => undefined);
      const fit = newestFirst(all?.map((one) => one.version) ?? []).find((version) => wants.get(name)!.every((want) => !want || meets(version, want, kind)));
      if (!fit) unread.add(by);
      return fit ? { name, version: fit, by } : undefined;
    });
    if (next.size > found.length) for (const by of [...next.values()].slice(found.length)) unread.add(by);
    level = found.flatMap((node) => (node ? [node] : []));
    for (const node of level) nodes.set(node.name, node);
  }
  return { nodes: [...nodes.values()], unread: [...unread] };
}

/** The licence of a package of these two lists, in the short names all lists use. */
export async function treeLicence(item: FoundPackage, get: typeof fetch, signal: AbortSignal): Promise<string[] | undefined> {
  if (item.kind === 'hex') return ((await json(`https://hex.pm/api/packages/${item.name}`, get, signal)) as { meta?: { licenses?: string[] } } | undefined)?.meta?.licenses;
  const tags = ((await json(`https://pub.dev/api/packages/${item.name}/score`, get, signal)) as { tags?: string[] } | undefined)?.tags;
  return tags?.flatMap((one) => { const name = /^license:(.+)$/.exec(one)?.[1]; return !name || /^(?:fsf-libre|osi-approved|unknown)$/.test(name) ? [] : [name]; });
}
