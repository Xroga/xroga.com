/**
 * Which published version a wish such as "^1.2" or "~> 7.0" gives, read from each language's own public list. Only the
 * name of the package is sent. Go's and Java's lists do not know private packages, so there a missing name proves nothing.
 */
import type { PackageKind, WantedPackage } from './packagesAdded.js';

export const plainVersion = (version: string) => version.trim().replace(/^[=v]+/, '');
const numbers = (version: string) => plainVersion(version).split(/[-+]/)[0]!.split('.').map((part) => Number.parseInt(part, 10) || 0);
const order = (a: string, b: string) => { const x = numbers(a), y = numbers(b); for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
const trial = (version: string) => /[a-z]/i.test(plainVersion(version).replace(/\.(?:RELEASE|Final|GA)$|-(?:jre|android)$/i, '').replace(/\+.*$/, ''));

/** Whether a version fits a wish; undefined when the wish is written in a way that is not known here. */
export function meets(version: string, wants: string, kind: PackageKind): boolean | undefined {
  let known = true;
  const fits = wants.split('||').some((choice) => (choice.trim().replace(/([=<>~^!])\s+/g, '$1').split(/\s*,\s*|\s+/).filter(Boolean)).every((part) => {
    const found = /^(\^|~>|~|>=|<=|>|<|==?|!=)?v?(\d+(?:\.(?:\d+|\*|x))*|\*)(?:[-+@][\w.-]*)?$/.exec(part);
    if (!found) { known = false; return false; }
    const way = found[1] ?? (kind === 'cargo' ? '^' : '='), open = /[*x]/.test(found[2]!), asked = numbers(found[2]!.replace(/\.?[*x].*$/, '') || '0'), given = numbers(version), d = order(version, asked.join('.'));
    if (found[2] === '*') return true;
    const same = (n: number) => asked.slice(0, n).every((v, i) => v === (given[i] ?? 0));
    if (open || (way === '=' && kind !== 'rubygems' && asked.length < 3 && kind !== 'packagist')) return same(asked.length);
    if (way === '^') { const first = asked.findIndex((v) => v > 0); return d >= 0 && same(first < 0 ? asked.length : first + 1); }
    if (way === '~>' || (way === '~' && kind === 'packagist')) return d >= 0 && same(Math.max(1, asked.length - 1));
    if (way === '~') return d >= 0 && same(Math.min(2, asked.length));
    return way === '>=' ? d >= 0 : way === '<=' ? d <= 0 : way === '>' ? d > 0 : way === '<' ? d < 0 : way === '!=' ? d !== 0 : d === 0;
  }));
  return known ? fits : undefined;
}

const LISTS: Partial<Record<PackageKind, { url: (name: string) => string; read: (text: string, name: string) => string[] }>> = {
  cargo: { url: (name) => { const n = name.toLowerCase(); return `https://index.crates.io/${n.length < 3 ? n.length : n.length === 3 ? `3/${n[0]}` : `${n.slice(0, 2)}/${n.slice(2, 4)}`}/${n}`; }, read: (text) => text.trim().split('\n').flatMap((line) => { const one = JSON.parse(line) as { vers: string; yanked?: boolean }; return one.yanked ? [] : [one.vers]; }) },
  rubygems: { url: (name) => `https://rubygems.org/api/v1/versions/${encodeURIComponent(name)}.json`, read: (text) => (JSON.parse(text) as Array<{ number: string }>).map((one) => one.number) },
  packagist: { url: (name) => `https://repo.packagist.org/p2/${name.toLowerCase()}.json`, read: (text, name) => (Object.entries((JSON.parse(text) as { packages: Record<string, Array<{ version: string }>> }).packages).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? []).map((one) => one.version) },
  pub: { url: (name) => `https://pub.dev/api/packages/${name}`, read: (text) => (JSON.parse(text) as { versions: Array<{ version: string; retracted?: boolean }> }).versions.flatMap((one) => (one.retracted ? [] : [one.version])) },
  hex: { url: (name) => `https://hex.pm/api/packages/${name}`, read: (text) => { const all = JSON.parse(text) as { releases: Array<{ version: string }>; retirements?: Record<string, unknown> }; return all.releases.flatMap((one) => (all.retirements?.[one.version] ? [] : [one.version])); } },
  nuget: { url: (name) => `https://api.nuget.org/v3-flatcontainer/${name.toLowerCase()}/index.json`, read: (text) => (JSON.parse(text) as { versions: string[] }).versions },
};

export type Resolved = { state: 'found'; version: string } | { state: 'missing' | 'no-version' | 'unknown' };
/** The version a package of these lists would be installed in: the newest one that fits, or for .NET the lowest. */
export async function resolveVersion(item: WantedPackage, read: (url: string) => Promise<Response>): Promise<Resolved> {
  const list = LISTS[item.kind];
  // Go and Java name one exact version.
  if (!list) { const version = plainVersion(item.wants); return /^\d[\w.+-]*$/.test(version) && !/\+$/.test(version) ? { state: 'found', version } : { state: 'unknown' }; }
  const response = await read(list.url(item.name));
  if (response.status === 404) return { state: 'missing' };
  if (!response.ok) return { state: 'unknown' };
  const all = list.read(await response.text(), item.name), wants = item.kind === 'nuget' && /^\d/.test(item.wants) ? `>=${item.wants}` : item.wants || '*';
  if (!all.length) return { state: 'unknown' };
  const exact = all.find((version) => plainVersion(version) === plainVersion(item.wants));
  if (exact) return { state: 'found', version: plainVersion(exact) };
  const steady = all.filter((version) => !trial(version)), choice = (steady.length ? steady : all).map((version) => ({ version, fits: meets(version, wants, item.kind) }));
  if (choice.some((one) => one.fits === undefined)) return { state: 'unknown' };
  const fitting = choice.filter((one) => one.fits).map((one) => one.version).sort(order);
  const version = item.kind === 'nuget' && item.wants ? fitting[0] : fitting.at(-1);
  return version ? { state: 'found', version: plainVersion(version) } : { state: 'no-version' };
}
