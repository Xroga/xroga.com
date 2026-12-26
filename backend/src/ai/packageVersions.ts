import { createHash } from 'node:crypto';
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

const LISTS: Partial<Record<PackageKind, { url: (name: string) => string; init?: (name: string) => RequestInit; read: (text: string, name: string) => string[] }>> = {
  cargo: { url: (name) => { const n = name.toLowerCase(); return `https://index.crates.io/${n.length < 3 ? n.length : n.length === 3 ? `3/${n[0]}` : `${n.slice(0, 2)}/${n.slice(2, 4)}`}/${n}`; }, read: (text) => text.trim().split('\n').flatMap((line) => { const one = JSON.parse(line) as { vers: string; yanked?: boolean }; return one.yanked ? [] : [one.vers]; }) },
  rubygems: { url: (name) => `https://rubygems.org/api/v1/versions/${encodeURIComponent(name)}.json`, read: (text) => (JSON.parse(text) as Array<{ number: string }>).map((one) => one.number) },
  packagist: { url: (name) => `https://repo.packagist.org/p2/${name.toLowerCase()}.json`, read: (text, name) => (Object.entries((JSON.parse(text) as { packages: Record<string, Array<{ version: string }>> }).packages).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? []).map((one) => one.version) },
  pub: { url: (name) => `https://pub.dev/api/packages/${name}`, read: (text) => (JSON.parse(text) as { versions: Array<{ version: string; retracted?: boolean }> }).versions.flatMap((one) => (one.retracted ? [] : [one.version])) },
  hex: { url: (name) => `https://hex.pm/api/packages/${name}`, read: (text) => { const all = JSON.parse(text) as { releases: Array<{ version: string }>; retirements?: Record<string, unknown> }; return all.releases.flatMap((one) => (all.retirements?.[one.version] ? [] : [one.version])); } },
  nuget: { url: (name) => `https://api.nuget.org/v3-flatcontainer/${name.toLowerCase()}/index.json`, read: (text) => (JSON.parse(text) as { versions: string[] }).versions },
};

const VERSIONS_TOML = (text: string) => text.split(/^\["/m).slice(1).flatMap((part) => (/^\s*yanked\s*=\s*true/m.test(part) ? [] : [part.slice(0, part.indexOf('"'))]));
Object.assign(LISTS, {
  // Swift has no list of its own: the versions of a package are the marks of its repository.
  swift: { url: (name) => `https://${name}.git/info/refs?service=git-upload-pack`, read: (text) => [...new Set(Array.from(text.matchAll(/refs\/tags\/v?(\d+\.\d+(?:\.\d+)?(?:-[\w.]+)?)(?:\^\{\})?$/gm), (match) => match[1]!))] },
  julia: { url: (name) => `https://raw.githubusercontent.com/JuliaRegistries/General/master/${name.endsWith('_jll') ? 'jll/' : ''}${name[0]!.toUpperCase()}/${name}/Versions.toml`, read: VERSIONS_TOML },
  cran: { url: (name) => `https://crandb.r-pkg.org/${name}/all`, read: (text) => Object.keys((JSON.parse(text) as { versions?: Record<string, unknown> }).versions ?? {}) },
  // The list of pods is cut into files by the first letters of the name's fingerprint, one pod a line: name and its versions.
  cocoapods: { url: (name) => `https://cdn.cocoapods.org/all_pods_versions_${createHash('md5').update(name).digest('hex').slice(0, 3).split('').join('_')}.txt`, read: (text, name) => text.split('\n').find((line) => line.startsWith(`${name}/`))?.trim().split('/').slice(1) ?? [] },
  // Anaconda's own answer for one package runs to megabytes, so conda-forge is asked through prefix.dev, which names the versions only.
  conda: { url: () => 'https://prefix.dev/api/graphql', init: (name) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'query($n: String!) { package(channelName: "conda-forge", name: $n) { versions(limit: 1000) { page { version } } } }', variables: { n: name } }) }), read: (text) => (JSON.parse(text) as { data: { package: { versions: { page: Array<{ version: string }> } } | null } }).data.package?.versions.page.map((one) => one.version) ?? [] },
  conan: { url: (name) => `https://center2.conan.io/v2/conans/search?q=${encodeURIComponent(name)}/*`, read: (text) => (JSON.parse(text) as { results: string[] }).results.map((one) => one.split('/')[1]!.split('@')[0]!) },
} satisfies typeof LISTS);
/** Where a name missing from its list may still be a real package: the second home of R's packages. */
const ELSEWHERE: Partial<Record<PackageKind, (name: string) => string>> = { cran: (name) => `https://bioconductor.org/packages/release/bioc/html/${name}.html`, conda: (name) => `https://api.anaconda.org/package/anaconda/${name}` };
/** R writes 1.8-7 where others write 1.8.7; elsewhere a number after a line marks a trial version. */
const even = (version: string, kind: PackageKind) => (kind === 'cran' ? version.replace(/-/g, '.') : version);
/** Published versions that are no trials, newest first; trials only when there is nothing else. */
export function newestFirst(all: readonly string[]): string[] { const steady = all.filter((version) => !trial(version)); return [...(steady.length ? steady : all)].sort((a, b) => order(b, a)); }

export type Resolved = { state: 'found'; version: string } | { state: 'missing' | 'no-version' | 'unknown' };
/** The version a package of these lists would be installed in: the newest one that fits, or for .NET the lowest. */
export async function resolveVersion(item: WantedPackage, read: (url: string, init?: RequestInit) => Promise<Response>): Promise<Resolved> {
  const list = LISTS[item.kind];
  // Go and Java name one exact version.
  if (!list) { const version = plainVersion(item.wants); return /^\d[\w.+-]*$/.test(version) && !/\+$/.test(version) ? { state: 'found', version } : { state: 'unknown' }; }
  const response = await read(list.url(item.name), list.init?.(item.name));
  if (response.status === 404) {
    const other = ELSEWHERE[item.kind];
    return other && (await read(other(item.name))).status !== 404 ? { state: 'unknown' } : { state: 'missing' };
  }
  if (!response.ok) return { state: 'unknown' };
  const said = list.read(await response.text(), item.name), written = new Map(said.map((version) => [even(version, item.kind), version])), all = [...written.keys()], wants = item.kind === 'nuget' && /^\d/.test(item.wants) ? `>=${item.wants}` : item.wants || '*';
  // C++'s list answers a name it does not know with an empty page.
  if (!all.length) {
    // conda-forge answers an unknown name with nothing; the name may still be on Anaconda's own channel.
    if (item.kind === 'conda') return { state: (await read(ELSEWHERE.conda!(item.name), { method: 'HEAD' })).status === 404 ? 'missing' : 'unknown' };
    return { state: item.kind === 'conan' || item.kind === 'cocoapods' ? 'missing' : 'unknown' };
  }
  const exact = all.find((version) => plainVersion(version) === even(plainVersion(item.wants), item.kind));
  if (exact) return { state: 'found', version: plainVersion(written.get(exact)!) };
  const steady = all.filter((version) => !trial(version)), choice = (steady.length ? steady : all).map((version) => ({ version, fits: meets(version, even(wants, item.kind), item.kind) }));
  if (choice.some((one) => one.fits === undefined)) return { state: 'unknown' };
  const fitting = choice.filter((one) => one.fits).map((one) => one.version).sort(order);
  const version = item.kind === 'nuget' && item.wants ? fitting[0] : fitting.at(-1);
  return version ? { state: 'found', version: plainVersion(written.get(version)!) } : { state: 'no-version' };
}
