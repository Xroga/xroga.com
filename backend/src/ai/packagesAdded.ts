/** Which packages a change adds, read from its package.json and requirements files. No network, so the website uses it as well. */
export interface WantedPackage { kind: 'npm' | 'pypi'; name: string; wants: string; dev?: boolean }
type BuildFiles = Record<string, string>;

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
