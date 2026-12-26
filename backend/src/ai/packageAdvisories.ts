/**
 * Whether the packages a build adds exist and have a published security problem in the version it would install. Read
 * from the public lists (OSV.dev, jsDelivr's version lookup, PyPI); only package names and versions are sent. What
 * could not be looked up is said to be unchecked, never safe.
 */
import { ECOSYSTEM, each, forgetGraph, licenceNotes, nestedProblems } from './packageGraph.js';

const PLAIN = /^[a-z0-9][a-z0-9._-]*$/i;
const NAME: Record<PackageKind, RegExp> = { npm: /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i, pypi: PLAIN, cargo: PLAIN, rubygems: PLAIN, nuget: PLAIN, pub: /^\w+$/, hex: /^\w+$/, julia: /^[A-Za-z]\w*$/, cocoapods: /^[A-Za-z0-9_][\w+.-]*$/, conda: /^[a-z0-9_][a-z0-9_.-]*$/, cran: /^[A-Za-z][A-Za-z0-9.]*$/, conan: /^[a-z0-9_][a-z0-9_+.-]*$/, swift: /^git(?:hub|lab)\.com\/[\w-][\w.-]*\/[\w-][\w.-]*$/i, packagist: /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i, go: /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/[a-z0-9._~-]*[a-z0-9_~-])*$/i, maven: /^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$/i };
const LIST: Record<PackageKind, string> = { npm: 'npm', pypi: 'PyPI', go: 'Go', cargo: 'crates.io', rubygems: 'RubyGems', packagist: 'Packagist', nuget: 'NuGet', maven: 'Maven Central', pub: 'pub.dev', hex: 'Hex', swift: 'GitHub', julia: 'Julia’s General registry', cocoapods: 'CocoaPods', conda: 'conda-forge', cran: 'CRAN', conan: 'ConanCenter' };
/** These lists tell of a problem without saying how grave it is, so each one counts. */
const UNLISTED = new Set<PackageKind>(['conan', 'cocoapods', 'conda']);
const NO_GRADE = new Set<PackageKind>(['julia', 'cran']);

import type { PackageKind, WantedPackage } from './packagesAdded.js';
import { resolveVersion } from './packageVersions.js';
export type { WantedPackage };
export interface PackageReport {
  /** Known problems with a mended version that fits the same major version, or a package that does not exist: to be repaired. */
  problems: string[];
  /** Problems the person should know of that a small version change does not solve. */
  notes: string[];
  checked: number;
  /** Packages behind the asked ones that were looked up too. */
  nested?: number;
  unchecked: string[];
}

interface Advisory { id: string; aliases?: string[]; summary?: string; database_specific?: { severity?: string }; severity?: Array<{ type: string; score: string }>; affected?: Array<{ package?: { name?: string; ecosystem?: string }; ranges?: Array<{ type?: string; events?: Array<{ introduced?: string; fixed?: string }> }> }> }
type Looked = { state: 'found'; version: string; bad: Array<{ id: string; grave: boolean; malicious: boolean; summary: string; fixed?: string }> } | { state: 'missing' } | { state: 'no-version' } | { state: 'unknown' };

const KEEP_MS = 3_600_000, MOST_KEPT = 3_000;
const kept = new Map<string, { at: number; value: Looked }>();

const numbers = (version: string) => version.split(/[-+]/)[0]!.split('.').map((part) => Number.parseInt(part, 10) || 0);
/** Enough order for published versions: by number, and a trial version before its release. */
export function before(a: string, b: string): boolean {
  const x = numbers(a), y = numbers(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return a.includes('-') && !b.includes('-');
}
/** Two versions of which the second can stand in for the first: the same major one, or the same minor one below 1.0. */
const fits = (from: string, to: string) => { const a = numbers(from), b = numbers(to); return a[0] === b[0] && (a[0] !== 0 || a[1] === b[1]); };

/** The first version after this one in which an advisory is mended. */
function mendedIn(advisory: Advisory, name: string, version: string): string | undefined {
  const same = (other = '') => other.toLowerCase().replace(/[_.]/g, '-') === name.toLowerCase().replace(/[_.]/g, '-');
  let best: string | undefined;
  for (const affected of advisory.affected ?? []) {
    if (!same(affected.package?.name)) continue;
    for (const range of affected.ranges ?? []) if (range.type !== 'GIT') for (const { fixed } of range.events ?? []) {
      if (fixed && before(version, fixed) && (!best || before(fixed, best))) best = fixed;
    }
  }
  return best;
}

async function lookUp(item: WantedPackage, get: typeof fetch, signal: AbortSignal): Promise<Looked> {
  const read = (url: string, init: RequestInit = {}) => get(url, { ...init, signal, redirect: 'error' });
  let version = item.kind === 'npm' || item.kind === 'pypi' ? /^\s*(?:[=v]*)(\d+\.\d+\.\d+(?:-[\w.]+)?)\s*$/.exec(item.wants)?.[1] : undefined;
  if (item.kind !== 'npm' && item.kind !== 'pypi') { const found = await resolveVersion(item, read); if (found.state !== 'found') return found; version = found.version; }
  if (item.kind === 'npm' && !version) {
    const response = await read(`https://data.jsdelivr.com/v1/packages/npm/${item.name}/resolved?specifier=${encodeURIComponent(item.wants || 'latest')}`);
    if (response.status === 404) {
      // One service not knowing a name is not enough to say that nobody published it.
      const own = await read(`https://registry.npmjs.org/${item.name.replace('/', '%2F')}`, { method: 'HEAD' });
      return own.status === 404 ? { state: 'missing' } : { state: 'unknown' };
    }
    if (!response.ok) return { state: 'unknown' };
    const found = (await response.json()) as { version?: string | null };
    if (!found.version) return { state: 'no-version' };
    version = found.version;
  }
  if (item.kind === 'pypi' && !version) {
    const response = await read(`https://pypi.org/pypi/${item.name}/json`);
    if (response.status === 404) return { state: 'missing' };
    if (!response.ok) return { state: 'unknown' };
    const latest = ((await response.json()) as { info?: { version?: string } }).info?.version;
    // Only a plain lower limit or no limit installs the newest version; anything else is not worked out here.
    const limit = /^\s*(?:(?:>=|~=)\s*([\d.]+))?\s*$/.exec(item.wants);
    if (!latest || !limit || (/~=/.test(item.wants) && !fits(limit[1]!, latest))) return { state: 'unknown' };
    version = latest;
  }
  // Nobody publishes the known problems of C++, CocoaPods or Conda packages by their name here; the caller is told so.
  if (UNLISTED.has(item.kind)) return { state: 'found', version: version!, bad: [] };
  const response = await read('https://api.osv.dev/v1/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version, package: { name: item.name, ecosystem: ECOSYSTEM[item.kind] } }) });
  if (!response.ok) return { state: 'unknown' };
  const { vulns = [] } = (await response.json()) as { vulns?: Advisory[] };
  // The same problem is listed under several names; the entry that says how grave it is comes first.
  const seen = new Set<string>(), bad: Extract<Looked, { state: 'found' }>['bad'] = [];
  for (const advisory of [...vulns].sort((a, b) => Number(Boolean(b.database_specific?.severity)) - Number(Boolean(a.database_specific?.severity)))) {
    if ([advisory.id, ...(advisory.aliases ?? [])].some((id) => seen.has(id))) continue;
    for (const id of [advisory.id, ...(advisory.aliases ?? [])]) seen.add(id);
    const malicious = advisory.id.startsWith('MAL-');
    bad.push({ id: advisory.id, malicious, grave: malicious || /^(?:HIGH|CRITICAL)$/i.test(advisory.database_specific?.severity ?? '') || (NO_GRADE.has(item.kind) && !advisory.database_specific?.severity), summary: (advisory.summary ?? '').replace(/[\r\n`]+/g, ' ').slice(0, 140), fixed: mendedIn(advisory, item.name, version!) });
  }
  return { state: 'found', version: version!, bad };
}

export async function packageReport(wanted: readonly WantedPackage[], get: typeof fetch = fetch, budgetMs = 6_000): Promise<PackageReport> {
  const report: PackageReport = { problems: [], notes: [], checked: 0, unchecked: [] };
  const signal = AbortSignal.timeout(budgetMs), now = Date.now();
  const found = await each(wanted, async (item) => {
    if (!NAME[item.kind].test(item.name) || item.name.length > 214) return { state: 'unknown' } as Looked;
    const key = `${item.kind} ${item.name.toLowerCase()} ${item.wants}`, known = kept.get(key);
    if (known && now - known.at < KEEP_MS) return known.value;
    const value = await lookUp(item, get, signal).catch((): Looked => ({ state: 'unknown' }));
    if (value.state !== 'unknown') { kept.delete(key); kept.set(key, { at: now, value }); if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!); }
    return value;
  });
  wanted.forEach((item, index) => {
    const value = found[index]!, name = item.name, where = LIST[item.kind];
    if (value.state === 'unknown') { report.unchecked.push(name); return; }
    if (value.state === 'missing') {
      // A name with a company in front may be private; it is not called an invention.
      if (name.startsWith('@')) report.unchecked.push(name);
      else { report.checked += 1; report.problems.push(`There is no package named “${name}” on ${where}, so the app cannot be installed. Use a real package, or write what is needed yourself; never keep a name that anyone could register.`); }
      return;
    }
    report.checked += 1;
    if (UNLISTED.has(item.kind) && value.state === 'found') report.unchecked.push(`known problems of ${name}`);
    if (value.state === 'no-version') { report.problems.push(`No published version of “${name}” fits “${item.wants}”, so the app cannot be installed. Use a version that exists.`); return; }
    const harmful = value.bad.filter((one) => one.malicious);
    if (harmful.length) { report.problems.push(`The package “${name}” ${value.version} is reported as malicious (${harmful[0]!.id}). Remove it.`); return; }
    // A tool used only while building is never open to the people who use the app.
    const grave = item.dev ? [] : value.bad.filter((one) => one.grave);
    if (!grave.length) return;
    const solved = grave.filter((one) => one.fixed && fits(value.version, one.fixed)), to = solved.map((one) => one.fixed!).reduce((a, b) => (a && !before(a, b) ? a : b), '');
    if (solved.length) report.problems.push(`${name} ${value.version} has a known security problem (${solved.slice(0, 3).map((one) => `${one.id}${one.summary ? `: ${one.summary}` : ''}`).join('; ')}). Use version ${to} or later.`);
    const open = grave.filter((one) => !solved.includes(one));
    if (open.length) report.notes.push(`${name} ${value.version} has a known security problem (${open.slice(0, 3).map((one) => one.id).join(', ')}) ${open.some((one) => one.fixed) ? `that is solved only in a newer main version (${open.find((one) => one.fixed)!.fixed})` : 'with no solved version yet'}`);
  });
  await lookBehind(wanted, found, report, get, signal);
  return report;
}

/** How long the packages behind the asked ones may take; what is known about the asked ones never waits longer. */
const BEHIND_MS = 2_500;
async function lookBehind(wanted: readonly WantedPackage[], found: readonly Looked[], report: PackageReport, get: typeof fetch, signal: AbortSignal): Promise<void> {
  const known = wanted.flatMap((item, i) => { const value = found[i]!; return value.state === 'found' ? [{ kind: item.kind, name: item.name, version: value.version, dev: item.dev, skip: report.problems.some((problem) => problem.startsWith(`${item.name} `) || problem.includes(`“${item.name}”`)) }] : []; });
  if (!known.length) return;
  const soon = AbortSignal.any([signal, AbortSignal.timeout(BEHIND_MS)]);
  const [behind, licences] = await Promise.all([nestedProblems(known, get, soon, mendedIn as never), licenceNotes(known, get, soon)]);
  report.notes.push(...licences);
  if (behind.checked) report.nested = behind.checked;
  if (behind.more) report.unchecked.push(`${behind.more} of the reports about packages behind yours`);
  if (behind.unread.length) report.unchecked.push(`what ${behind.unread.slice(0, 4).join(', ')}${behind.unread.length > 4 ? ` and ${behind.unread.length - 4} more` : ''} ${behind.unread.length === 1 ? 'brings' : 'bring'} along`);
  const by = new Map<string, typeof behind.problems>();
  for (const one of behind.problems) { const key = `${one.name} ${one.version}`; by.set(key, [...(by.get(key) ?? []), one]); }
  for (const [key, list] of by) {
    const { name, version, by: parent, kind } = list[0]!, harmful = list.find((one) => one.malicious);
    if (harmful) { report.problems.push(`The package “${name}” ${version}, which ${parent} brings along, is reported as malicious (${harmful.id}). Remove ${parent}.`); continue; }
    const solved = list.filter((one) => one.fixed && fits(version, one.fixed)), to = solved.map((one) => one.fixed!).reduce((a, b) => (a && !before(a, b) ? a : b), ''), ids = (of: typeof list) => of.slice(0, 3).map((one) => `${one.id}${one.summary ? `: ${one.summary}` : ''}`).join('; ');
    if (solved.length) report.problems.push(`${key}, which ${parent} brings along, has a known security problem (${ids(solved)}). ${kind === 'npm' ? `Add "overrides": { "${name}": "${to}" } to package.json, or use a newer ${parent}` : kind === 'pypi' ? `Add ${name}>=${to} to requirements.txt, or use a newer ${parent}` : `Ask for ${name} ${to} itself, or use a newer ${parent}`}.`);
    else report.notes.push(`${key}, which ${parent} brings along, has a known security problem (${list.slice(0, 3).map((one) => one.id).join(', ')}) that a small version change does not solve`);
  }
}

export const forgetPackages = () => { kept.clear(); forgetGraph(); };
