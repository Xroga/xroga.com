/**
 * Which files depend on a file, read from their imports: what a change could break (the idea of Graphify's
 * "affected" walk, Apache-2.0; written here, no code copied). It runs on a repository snapshot and keeps nothing.
 */
type Snapshot = ReadonlyArray<{ path: string; content: string }>;

const SCRIPT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.css', '.scss'];
const JS_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+|@import\s+(?:url\()?)['"]([^'"\n]+)['"]/g;
const PY_IMPORT = /^[ \t]*(?:from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+([^\n#]+)|import[ \t]+([\w.]+))/gm;

const join = (from: string, to: string) => {
  const parts = from.split('/').slice(0, -1);
  for (const part of to.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
};

const forms = (base: string, extensions: string[]) => [base, ...extensions.map((e) => base + e), ...extensions.map((e) => `${base}/index${e}`)];

/** The repository's own packages by name, so `import '@acme/shared'` in another app leads to the shared source. */
function packagesOf(snapshot: Snapshot): Map<string, { dir: string; entries: string[]; exports: Record<string, unknown> }> {
  const found = new Map<string, { dir: string; entries: string[]; exports: Record<string, unknown> }>();
  const twice = new Set<string>();
  for (const file of snapshot) {
    if (!/(?:^|\/)package\.json$/.test(file.path)) continue;
    let manifest: Record<string, unknown>;
    try { manifest = JSON.parse(file.content) as Record<string, unknown>; } catch { continue; }
    if (!manifest || typeof manifest.name !== 'string' || !manifest.name) continue;
    if (found.has(manifest.name)) twice.add(manifest.name);
    const exported = manifest.exports;
    const table = exported && typeof exported === 'object' && Object.keys(exported).some((key) => key.startsWith('.')) ? exported as Record<string, unknown> : { '.': exported };
    found.set(manifest.name, { dir: file.path.slice(0, -'package.json'.length), exports: table,
      entries: [manifest.source, manifest.module, manifest.main, manifest.types].filter((one): one is string => typeof one === 'string') });
  }
  // Two packages with one name: which is meant cannot be told.
  for (const name of twice) found.delete(name);
  return found;
}

/** Every file an `exports` entry can point at, whatever its conditions. */
const targetsOf = (entry: unknown): string[] => typeof entry === 'string' ? [entry]
  : entry && typeof entry === 'object' ? Object.values(entry).flatMap(targetsOf) : [];

function importsOf(file: { path: string; content: string }, paths: ReadonlySet<string>, all: readonly string[], packages: ReturnType<typeof packagesOf>): string[] {
  const found = new Set<string>();
  // An alias such as @/lib/x is matched by the end of the path; more than one match is too uncertain to report.
  const bySuffix = (names: string[]) => {
    for (const name of names) {
      const hits = all.filter((path) => path === name || path.endsWith('/' + name));
      if (hits.length === 1) return found.add(hits[0]!);
    }
    return found;
  };
  if (file.path.endsWith('.py')) {
    for (const match of file.content.matchAll(PY_IMPORT)) {
      const module = match[1] ?? match[3] ?? '';
      const dots = /^\.*/.exec(module)![0].length;
      const rest = module.slice(dots).replace(/\./g, '/');
      const base = dots ? join(file.path, '../'.repeat(dots - 1) + rest) : rest;
      const names = (match[2] ?? '').replace(/[()]/g, '').split(',').map((n) => n.trim().split(/\s+/)[0]!).filter((n) => /^\w+$/.test(n));
      for (const target of [base, ...names.map((n) => (base ? `${base}/${n}` : n))]) {
        if (!target) continue;
        const wanted = [`${target}.py`, `${target}/__init__.py`];
        const exact = wanted.find((path) => paths.has(path));
        if (exact) found.add(exact); else if (!dots) bySuffix(wanted);
      }
    }
  } else {
    for (const match of file.content.matchAll(JS_IMPORT)) {
      const spec = match[1]!;
      // ".js" in a TypeScript import names the ".ts" file beside it.
      const bare = spec.replace(/\.[mc]?jsx?$/, '');
      if (spec.startsWith('.')) {
        const hit = [...forms(join(file.path, spec), SCRIPT), ...forms(join(file.path, bare), SCRIPT)].find((path) => paths.has(path));
        if (hit) found.add(hit);
      } else if (/^[@~#]\//.test(spec)) bySuffix(forms(bare.slice(2), SCRIPT));
      else {
        const name = spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');
        const home = packages.get(name);
        if (!home) continue;
        const rest = spec.slice(name.length + 1);
        // Built files are rarely in the repository, so the usual source places come after what the package names.
        const named = [...targetsOf(home.exports[rest ? `./${rest}` : '.']), ...(rest ? [rest, `src/${rest}`] : [...home.entries, 'src/index', 'index', 'src/main'])];
        const hit = named.flatMap((one) => {
          const target = join(home.dir, one);
          return [...forms(target, SCRIPT), ...forms(target.replace(/(?:\.d\.ts|\.[mc]?jsx?)$/, ''), SCRIPT)];
        }).find((path) => paths.has(path));
        if (hit) found.add(hit);
      }
    }
  }
  found.delete(file.path);
  return [...found];
}

/** The files that import this one themselves. */
export function importers(snapshot: Snapshot, target: string): string[] {
  const all = snapshot.map((file) => file.path), paths = new Set(all), packages = packagesOf(snapshot);
  return snapshot.filter((file) => file.path !== target && importsOf(file, paths, all, packages).includes(target)).map((file) => file.path);
}

/** For each target, the files that import it, then the files that import those, and so on to the end; nearest first. */
export function dependents(snapshot: Snapshot, targets: readonly string[]): Array<{ target: string; files: string[] }> {
  const all = snapshot.map((file) => file.path);
  const paths = new Set(all);
  const users = new Map<string, string[]>();
  const packages = packagesOf(snapshot);
  for (const file of snapshot) for (const imported of importsOf(file, paths, all, packages)) users.set(imported, [...(users.get(imported) ?? []), file.path]);
  return targets.filter((target) => users.has(target)).map((target) => {
    const seen = new Set([target]);
    let edge = [target];
    while (edge.length) {
      edge = edge.flatMap((path) => users.get(path) ?? []).filter((path) => !seen.has(path) && seen.add(path));
    }
    seen.delete(target);
    return { target, files: [...seen] };
  });
}

export function dependentNotes(snapshot: Snapshot, targets: readonly string[]): string {
  const lines = dependents(snapshot, targets).map(({ target, files }) =>
    `- ${target} is used by ${files.slice(0, 15).join(', ')}${files.length > 15 ? ` and ${files.length - 15} more` : ''}`);
  return lines.length ? `Files that depend on what you asked about. Check them before changing a name, a signature or behaviour:\n${lines.join('\n')}` : '';
}
