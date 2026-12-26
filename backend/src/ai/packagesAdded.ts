/** Which packages a change adds, read from the list each language keeps: package.json, requirements, pyproject.toml, go.mod, Cargo.toml,
 * Gemfile, composer.json, project files of .NET, pom.xml, Gradle, pubspec.yaml and mix.exs. No network, so the website uses it as well. */
export const PACKAGE_KINDS = ['npm', 'pypi', 'go', 'cargo', 'rubygems', 'packagist', 'nuget', 'maven', 'pub', 'hex'] as const;
export type PackageKind = (typeof PACKAGE_KINDS)[number];
export interface WantedPackage { kind: PackageKind; name: string; wants: string; dev?: boolean }
type BuildFiles = Record<string, string>;

const python = (line: string): WantedPackage[] => {
  const found = /^\s*([A-Za-z0-9][\w.-]*)\s*(?:\[[^\]]*\])?\s*((?:[=<>!~]=?=?\s*[^\s;#,]+\s*,?\s*)*)(?:;.*|#.*)?$/.exec(line);
  return found ? [{ kind: 'pypi', name: found[1]!, wants: found[2]!.trim().replace(/^===?\s*/, '') }] : [];
};
const one = (kind: PackageKind, name: string, wants: string, dev?: boolean): WantedPackage => ({ kind, name, wants: wants.trim(), ...(dev ? { dev: true } : {}) });
/** The parts of a TOML file by their headings, with the lines of each. */
const sections = (body: string) => body.split(/^\s*\[+\s*(?=[\w"'.-]+\s*\]+\s*(?:#.*)?$)/m).slice(1).map((part) => ({ name: part.slice(0, part.indexOf(']')).trim(), lines: part.slice(part.indexOf('\n') + 1).split(/\r?\n/) }));
const tag = (text: string, name: string) => new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`).exec(text)?.[1];

/** The lists of the languages besides JavaScript. What is taken from a folder or a repository is not on a public list. */
function others(path: string, body: string): WantedPackage[] {
  const file = path.split('/').pop()!;
  if (file === 'go.mod') {
    const swapped = new Set(Array.from(body.matchAll(/^\s*(?:replace\s+)?(\S+)(?:\s+v\S+)?\s+=>/gm), (match) => match[1]));
    return Array.from(body.replace(/^\s*(?:exclude|replace|retract)\s*\([\s\S]*?^\s*\)/gm, '').matchAll(/^\s*(?:require\s+)?([\w.-]+\.[a-z]{2,}(?:\/[\w.~-]+)*)\s+(v\d+\.\d+\.\d+[\w.+-]*)/gm)).filter((match) => !swapped.has(match[1])).map((match) => one('go', match[1]!, match[2]!));
  }
  if (file === 'Cargo.toml') return sections(body).flatMap(({ name, lines }) => {
    const single = /(?:^|\.)((?:dev-|build-)?dependencies)\.["']?([\w-]+)["']?$/.exec(name), group = /(?:^|\.)((?:dev-|build-)?dependencies)$/.exec(name);
    if (single) { const text = lines.join('\n'), version = /^\s*version\s*=\s*"([^"]+)"/m.exec(text)?.[1]; return version && !/^\s*(?:path|git)\s*=/m.test(text) ? [one('cargo', single[2]!, version, single[1] !== 'dependencies')] : []; }
    if (!group) return [];
    return lines.flatMap((line) => { const found = /^\s*([\w-]+)\s*=\s*(?:"([^"]+)"|\{(.*)\})/.exec(line), more = found?.[3], version = found?.[2] ?? /\bversion\s*=\s*"([^"]+)"/.exec(more ?? '')?.[1]; return found && version && !/\b(?:path|git|registry)\s*=/.test(more ?? '') ? [one('cargo', /\bpackage\s*=\s*"([^"]+)"/.exec(more ?? '')?.[1] ?? found[1]!, version, group[1] !== 'dependencies')] : []; });
  });
  if (file === 'pyproject.toml') return sections(body).flatMap(({ name, lines }) => {
    const text = lines.join('\n');
    if (name === 'project') return Array.from((/^\s*dependencies\s*=\s*\[([\s\S]*?)\]\s*(?:#.*)?$/m.exec(text)?.[1] ?? '').matchAll(/"([^"]+)"|'([^']+)'/g)).flatMap((match) => python(match[1] ?? match[2]!));
    if (!/^tool\.poetry\.(?:dependencies|group\.[\w-]+\.dependencies|dev-dependencies)$/.test(name)) return [];
    return lines.flatMap((line) => { const found = /^\s*([\w.-]+)\s*=\s*(?:"([^"]+)"|\{.*\bversion\s*=\s*"([^"]+)".*\})/.exec(line), wants = found?.[2] ?? found?.[3]; return !found || !wants || found[1] === 'python' ? [] : [one('pypi', found[1]!, wants === '*' ? '' : wants.replace(/^\^\s*/, '~='), name !== 'tool.poetry.dependencies')]; });
  });
  if (file === 'Gemfile' || /\.gemspec$/.test(file)) return Array.from(body.matchAll(/^\s*(?:gem|\w+\.add_(?:runtime_|development_)?dependency)[ (]\s*["']([\w.-]+)["']((?:\s*,\s*["'][^"']+["'])*)([^\n]*)/gm)).filter((match) => !/\b(?:git|github|path|source)\s*[:=]/.test(match[3]!)).map((match) => one('rubygems', match[1]!, Array.from(match[2]!.matchAll(/["']([^"']+)["']/g), (part) => part[1]).join(', '), /group\s*[:=].*(?:test|development)|add_development/.test(match[0])));
  if (file === 'composer.json') { try { const manifest = JSON.parse(body) as Record<string, Record<string, unknown> | undefined>; return (['require', 'require-dev'] as const).flatMap((group) => Object.entries(manifest[group] ?? {}).flatMap(([name, wants]) => (name.includes('/') && typeof wants === 'string' && !/dev-|@dev/.test(wants) ? [one('packagist', name, wants, group === 'require-dev')] : []))); } catch { return []; } }
  if (/\.(?:cs|fs|vb)proj$|^Directory\.Packages\.props$/i.test(file)) return Array.from(body.matchAll(/<Package(?:Reference|Version)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Package(?:Reference|Version)>)/g)).flatMap((match) => { const name = /\bInclude\s*=\s*"([^"$]+)"/.exec(match[1]!)?.[1], wants = /\bVersion\s*=\s*"([^"$]+)"/.exec(match[1]!)?.[1] ?? tag(match[2] ?? '', 'Version'); return name && wants ? [one('nuget', name, wants, /PrivateAssets\s*=\s*"all"/i.test(match[1]!))] : []; });
  if (file === 'pom.xml') return Array.from(body.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)).flatMap((match) => { const own = match[1]!, group = tag(own, 'groupId'), name = tag(own, 'artifactId'), said = tag(own, 'version'), held = /^\$\{([\w.-]+)\}$/.exec(said ?? '')?.[1], wants = held ? tag(body, held.replace(/\./g, '\\.')) : said; return group && name && wants && !`${group}${wants}`.includes('$') ? [one('maven', `${group}:${name}`, wants, tag(own, 'scope') === 'test')] : []; });
  if (/\.gradle(?:\.kts)?$/.test(file)) return Array.from(body.matchAll(/^\s*(\w*(?:[iI]mplementation|[aA]pi|[cC]ompileOnly|[rR]untimeOnly))\s*\(?\s*["']([\w.-]+:[\w.-]+):([\w.+-]+)["']/gm)).map((match) => one('maven', match[2]!, match[3]!, /^(?:test|androidTest)/.test(match[1]!)));
  if (/^pubspec\.ya?ml$/.test(file)) return Array.from(body.matchAll(/^(dependencies|dev_dependencies)\s*:[ \t]*(?:#.*)?\r?\n((?:[ \t]+.*(?:\r?\n|$)|[ \t]*(?:#.*)?\r?\n)*)/gm)).flatMap((group) => {
    const deep = /^([ \t]+)[\w]/m.exec(group[2]!)?.[1] ?? '  ';
    // A package given over several lines comes from the kit itself, a folder or a repository.
    return group[2]!.split(/\r?\n/).flatMap((line) => { const found = /^([ \t]+)(\w+)\s*:\s*(?:"([^"]+)"|'([^']+)'|([^\s#{][^#]*?))\s*(?:#.*)?$/.exec(line), wants = found?.[3] ?? found?.[4] ?? found?.[5]; return found && wants && found[1] === deep ? [one('pub', found[2]!, wants === 'any' ? '' : wants, group[1] !== 'dependencies')] : []; });
  });
  if (file === 'mix.exs') return Array.from(body.replace(/^\s*#.*$/gm, '').matchAll(/\{\s*:(\w+)\s*,\s*"([^"]+)"([^{}]*)\}/g)).filter((match) => !/\b(?:path|git|github|organization|repo|hex|in_umbrella)\s*:/.test(match[3]!)).map((match) => one('hex', match[1]!, match[2]!.replace(/\s+and\s+/g, ', ').replace(/\s+or\s+/g, ' || '), /only\s*:\s*(?:\[[^\]]*\]|:\w+)/.test(match[3]!) && !/:prod/.test(match[3]!)));
  return [];
}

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
    return body.split(/\r?\n/).flatMap(python);
  }
  return others(path, body);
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
