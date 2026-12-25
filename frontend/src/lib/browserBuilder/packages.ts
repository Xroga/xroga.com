/** The packages a build adds or changes, looked up beside the other checks so that they add no wait of their own. */
import type { BuildFiles, CheckResult } from './loop';

export interface WantedPackage { kind: 'npm' | 'pypi'; name: string; wants: string; dev?: boolean }
export interface PackageReport { problems: string[]; notes: string[]; checked: number; nested?: number; unchecked: string[] }
export type AskPackages = (packages: WantedPackage[], signal?: AbortSignal) => Promise<PackageReport>;

const MOST = 150;
/** How long the finished check may still wait for an answer about packages. */
const PATIENCE_MS = 2_500;

function listed(path: string, body: string): WantedPackage[] {
  if (/(?:^|\/)package\.json$/.test(path)) {
    try {
      const manifest = JSON.parse(body) as Record<string, Record<string, unknown> | undefined>;
      return (['dependencies', 'devDependencies'] as const).flatMap((group) => Object.entries(manifest[group] ?? {}).flatMap(([name, wants]) =>
        // A folder, a repository or another name for a package is not on the public list under this name.
        (typeof wants === 'string' && !/[:/]/.test(wants) ? [{ kind: 'npm' as const, name, wants, ...(group === 'devDependencies' ? { dev: true } : {}) }] : [])));
    } catch { return []; }
  }
  if (/(?:^|\/)requirements[^/]*\.txt$/i.test(path)) {
    return body.split(/\r?\n/).flatMap((line) => {
      const found = /^\s*([A-Za-z0-9][\w.-]*)\s*(?:\[[^\]]*\])?\s*((?:[=<>!~]=?=?\s*[^\s;#,]+\s*,?\s*)*)(?:;.*|#.*)?$/.exec(line);
      return found ? [{ kind: 'pypi' as const, name: found[1]!, wants: found[2]!.trim().replace(/^===?\s*/, '') }] : [];
    });
  }
  return [];
}

/** Only what this build brings in: a repository's own older packages are not this change's doing. */
export function packagesOf(files: BuildFiles, base: BuildFiles = {}): WantedPackage[] {
  const own = new Set(Object.entries({ ...base, ...files }).flatMap(([path, body]) => { if (!/(?:^|\/)package\.json$/.test(path)) return []; try { return [(JSON.parse(body) as { name?: string }).name]; } catch { return []; } }));
  const found = new Map<string, WantedPackage>();
  for (const [path, body] of Object.entries(files)) {
    if (body === base[path] || /(?:^|\/)node_modules\//.test(path)) continue;
    const before = new Set(listed(path, base[path] ?? '').map((item) => `${item.kind} ${item.name} ${item.wants}`));
    for (const item of listed(path, body)) {
      const key = `${item.kind} ${item.name} ${item.wants}`;
      if (before.has(key) || own.has(item.name)) continue;
      if (!found.has(key) || !item.dev) found.set(key, item);
    }
  }
  return [...found.values()];
}

/** Starts the lookup; the returned call gives what is known once the other checks are over. */
export function lookUpPackages(files: BuildFiles, base: BuildFiles | undefined, ask: AskPackages | undefined, signal?: AbortSignal, patience = PATIENCE_MS): () => Promise<CheckResult> {
  const nothing = { failures: [], checked: [], unchecked: [] };
  const wanted = ask ? packagesOf(files, base) : [];
  if (!ask || !wanted.length) return async () => nothing;
  const asked = ask(wanted.slice(0, MOST), signal).catch(() => undefined);
  return async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const report = await Promise.race([asked, new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), patience); })]);
    clearTimeout(timer);
    const missed = report ? [...report.unchecked, ...wanted.slice(MOST).map((item) => item.name)] : wanted.map((item) => item.name);
    const names = `${missed.slice(0, 6).join(', ')}${missed.length > 6 ? ` and ${missed.length - 6} more` : ''}`;
    return {
      failures: report?.problems ?? [],
      checked: report?.checked ? [`Looked up ${report.checked} ${report.checked === 1 ? 'package' : 'packages'}${report.nested ? ` and the ${report.nested} behind ${report.checked === 1 ? 'it' : 'them'}` : ''} for known security problems`] : [],
      unchecked: [...(report?.notes ?? []), ...(missed.length ? [`Known security problems could not be looked up for: ${names}`] : [])],
    };
  };
}
