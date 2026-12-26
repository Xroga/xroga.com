/**
 * Which files depend on a file, read from their imports: what a change could break (the idea of Graphify's
 * "affected" walk, Apache-2.0; written here, no code copied). It runs on a repository snapshot and keeps nothing.
 */
type Snapshot = ReadonlyArray<{ path: string; content: string }>;

const SCRIPT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.css', '.scss'];
const JS_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+|@import\s+(?:url\()?)['"]([^'"\n]+)['"]/g;
const PY_IMPORT = /^[ \t]*(?:from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#]+)|import[ \t]+([\w.]+(?:[ \t]+as[ \t]+\w+)?(?:[ \t]*,[ \t]*[\w.]+(?:[ \t]+as[ \t]+\w+)?)*))/gm;
/** An import that is commented out is not one. */
const LINE_COMMENT = /^[ \t]*(?:\/\/|\*|\/\*).*$/gm;

const join = (from: string, to: string) => {
  const parts = from.split('/').slice(0, -1);
  for (const part of to.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
};

/** The files a path may stand for. */
const forms = (base: string, extensions: string[]) => [base, ...extensions.map((e) => base + e), ...extensions.map((e) => `${base}/index${e}`)];

/** A settings file with comments and a comma too many, as tsconfig files are written. Text inside quotes is left alone. */
function looseJson(text: string): Record<string, unknown> | undefined {
  const plain = text.replace(/^\uFEFF/, '').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, quoted: string | undefined) => quoted ?? '')
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, quoted: string | undefined) => quoted ?? '');
  try { const value: unknown = JSON.parse(plain); return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined; } catch { return undefined; }
}
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const texts = (value: unknown): string[] => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(texts) : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];

/** Short names a project gives to its own folders: `paths` and `baseUrl` of a tsconfig, `imports` of a package, and packages of the same repository. */
type Names = Array<{ within: string; from: string; exact: boolean; to: string[] }>;
/** What is built is made from the source beside it: dist/cart.js comes from src/cart.ts. */
const sources = (path: string) => [path, path.replace(/(^|\/)(?:dist|build|lib|out|esm|cjs)\//, '$1src/'), path.replace(/(^|\/)(?:dist|build|lib|out|esm|cjs)\//, '$1')];

/** (The three places codeindex reads them from, MIT; written here.) */
function projectNames(snapshot: Snapshot): Names {
  const names: Names = [];
  // Two packages with one name leave it open which is meant, so neither is taken.
  const called = new Map<string, number>();
  for (const file of snapshot) if (/(^|\/)package\.json$/.test(file.path)) { const name = looseJson(file.content)?.name; if (typeof name === 'string') called.set(name, (called.get(name) ?? 0) + 1); }
  const add = (within: string, base: string, from: string, targets: string[]) => {
    const to = targets.map((one) => join(`${base ? `${base}/` : ''}x`, one));
    if (to.length) names.push({ within, from: from.replace(/\*.*$/, ''), exact: !from.includes('*'), to });
  };
  for (const file of snapshot) {
    const at = file.path.split('/').slice(0, -1).join('/');
    if (/(^|\/)(?:tsconfig|jsconfig)[\w.-]*\.json$/.test(file.path)) {
      const options = record(looseJson(file.content)?.compilerOptions), base = typeof options.baseUrl === 'string' ? join(`${at ? `${at}/` : ''}x`, options.baseUrl) : undefined;
      for (const [from, to] of Object.entries(record(options.paths))) add(at, base ?? at, from, texts(to));
      if (base !== undefined) names.push({ within: at, from: '', exact: false, to: [base ? `${base}/*` : '*'] });
    } else if (/(^|\/)package\.json$/.test(file.path)) {
      const about = looseJson(file.content);
      if (!about) continue;
      for (const [from, to] of Object.entries(record(about.imports))) add(at, at, from, texts(to).flatMap(sources));
      if (typeof about.name !== 'string' || !about.name || called.get(about.name)! > 1) continue;
      const outside = record(about.exports), byPart = Object.keys(outside).some((key) => key.startsWith('.'));
      add('', at, about.name, [...texts(about.source), ...texts(byPart ? outside['.'] : about.exports), ...texts(about.types), ...texts(about.module), ...texts(about.main)].flatMap(sources).concat(['src/index', 'index', 'src/main']));
      for (const [part, to] of Object.entries(outside)) if (part.startsWith('./')) add('', at, `${about.name}/${part.slice(2)}`, texts(to).flatMap(sources));
      add('', at, `${about.name}/*`, ['*', 'src/*']);
    }
  }
  // The settings nearest to a file speak first, then the most exact name.
  return names.sort((a, b) => b.within.length - a.within.length || Number(b.exact) - Number(a.exact) || b.from.length - a.from.length);
}

function importsOf(file: { path: string; content: string }, paths: ReadonlySet<string>, all: readonly string[], names: Names = []): string[] {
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
      if (match[3]?.includes(',')) { for (const one of match[3].split(',')) { const path = one.trim().split(/\s+/)[0]!.replace(/\./g, '/'); bySuffix([`${path}.py`, `${path}/__init__.py`]); } continue; }
      const module = match[1] ?? match[3]?.split(/\s+/)[0] ?? '';
      const dots = /^\.*/.exec(module)![0].length;
      const rest = module.slice(dots).replace(/\./g, '/');
      const base = dots ? join(file.path, '../'.repeat(dots - 1) + rest) : rest;
      const names = (match[2] ?? '').replace(/#[^\n]*|[()]/g, '').split(',').map((n) => n.trim().split(/\s+/)[0]!).filter((n) => /^\w+$/.test(n));
      for (const target of [base, ...names.map((n) => (base ? `${base}/${n}` : n))]) {
        if (!target) continue;
        const wanted = [`${target}.py`, `${target}/__init__.py`];
        const exact = wanted.find((path) => paths.has(path));
        if (exact) found.add(exact); else if (!dots) bySuffix(wanted);
      }
    }
  } else if (OTHER.test(file.path)) {
    for (const wanted of otherImports(file)) {
      const exact = wanted.map((path) => join(file.path, path)).find((path) => paths.has(path));
      if (exact) found.add(exact); else bySuffix(wanted.map((path) => path.replace(/^(?:\.\.?\/)+/, '')));
    }
  } else {
    for (const match of file.content.replace(LINE_COMMENT, '').matchAll(JS_IMPORT)) {
      const spec = match[1]!;
      // ".js" in a TypeScript import names the ".ts" file beside it.
      const bare = spec.replace(/\.[mc]?jsx?$/, '');
      if (spec.startsWith('.')) {
        const hit = [...forms(join(file.path, spec), SCRIPT), ...forms(join(file.path, bare), SCRIPT)].find((path) => paths.has(path));
        if (hit) found.add(hit);
      } else {
        const hit = names.filter((one) => (!one.within || file.path.startsWith(`${one.within}/`)) && (one.exact ? spec === one.from : spec.startsWith(one.from)))
          .flatMap((one) => one.to.flatMap((to) => [spec, bare].flatMap((said) => { const path = to.replace('*', said.slice(one.from.length)); return [...forms(path, SCRIPT), ...forms(path.replace(/(?:\.d)?\.[mc]?[jt]sx?$/, ''), SCRIPT)]; })))
          .find((path) => paths.has(path));
        if (hit) found.add(hit); else if (/^[@~#]\//.test(spec)) bySuffix(forms(bare.slice(2), SCRIPT));
      }
    }
  }
  found.delete(file.path);
  return [...found];
}

/** The files that use this one themselves. */
export const importers = (snapshot: Snapshot, target: string): string[] => dependents(snapshot, [target], 1)[0]?.files ?? [];

const OTHER = /\.(c|cc|cpp|cxx|h|hh|hpp|rs|rb|rake|php|dart|lua|sh|bash)$/i;
/** The files other languages name in their code, each as the paths it may have (the forms codeindex reads, MIT; written here). */
function otherImports(file: { path: string; content: string }): string[][] {
  const kind = OTHER.exec(file.path)![1]!.toLowerCase();
  const all = (form: RegExp) => Array.from(file.content.matchAll(form), (match) => match[1]!);
  if (/^(c|h)/.test(kind)) return all(/^[ \t]*#[ \t]*include[ \t]*"([^"\n]+)"/gm).map((path) => [path]);
  if (kind === 'rs') {
    const own = file.path.split('/').at(-1)!.replace(/\.rs$/, ''), inside = /^(mod|lib|main)$/.test(own) ? '' : `${own}/`;
    return [...all(/^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?mod[ \t]+(\w+)[ \t]*;/gm).map((name) => [`${inside}${name}.rs`, `${inside}${name}/mod.rs`]),
      // crate::shop::cart::Cart is shop/cart.rs, or a part of shop.rs.
      ...all(/^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?use[ \t]+crate::([\w:]+)/gm).map((path) => { const parts = path.split('::').filter(Boolean); return parts.flatMap((_, at) => { const base = `src/${parts.slice(0, parts.length - at).join('/')}`; return [`${base}.rs`, `${base}/mod.rs`]; }); })];
  }
  if (kind === 'rb' || kind === 'rake') return all(/^[ \t]*require(?:_relative)?[ \t(]+['"]([^'"\n]+)['"]/gm).map((path) => [path.endsWith('.rb') ? path : `${path}.rb`]);
  if (kind === 'php') return all(/\b(?:require|include)(?:_once)?[ \t(]+(?:__DIR__[ \t]*\.[ \t]*)?['"]\/?([^'"\n]+)['"]/g).map((path) => [path]);
  if (kind === 'dart') return all(/^[ \t]*(?:import|export|part)[ \t]+['"]([^'"\n]+\.dart)['"]/gm).map((path) => [path.replace(/^package:[^/]+\//, 'lib/')]);
  if (kind === 'lua') return all(/\brequire[ \t(]+['"]([\w./-]+)['"]/g).map((path) => { const base = path.replace(/\./g, '/'); return [`${base}.lua`, `${base}/init.lua`]; });
  return all(/^[ \t]*(?:source|\.)[ \t]+["']?(?:\$\([^)]*\)\/|\$\{[^}]*\}\/)?([\w./-]+)/gm).map((path) => [path]);
}

/** Languages whose files use each other by type name, often with no import at all: the same package, a namespace, or loading by name. */
const BY_TYPE: Record<string, string> = { java: 'jvm', kt: 'jvm', kts: 'jvm', scala: 'jvm', groovy: 'jvm', cs: 'net', swift: 'swift', rb: 'ruby', rake: 'ruby', php: 'php', ex: 'elixir', exs: 'elixir', go: 'go' };
const TYPE = /^[ \t]*(?:(?:public|private|protected|internal|open|static|final|abstract|sealed|readonly|partial|data|value|case|override|fileprivate|indirect|inner|annotation)[ \t]+)*(?:class|interface|struct|enum|trait|object|record|protocol|module|actor|defmodule)[ \t]+(?:class[ \t]+)?([A-Z][\w.]*\w|[A-Z])/gm;
const GO_NAME = /^(?:func(?:[ \t]*\([^)]*\))?|type|var|const)[ \t]+([A-Za-z_]\w*)/gm;
const NOTE = /^[ \t]*(?:\/\/|#|\*|\/\*).*$/gm;

/** Uses by name: a type that only one file declares is used by every other file of that language that writes it. For Go, a name of a package is used by the files beside it and by those that import the package. */
function usesByName(snapshot: Snapshot): Array<[user: string, used: string]> {
  const family = (path: string) => BY_TYPE[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase() ?? ''];
  const code = snapshot.filter((file) => family(file.path));
  if (!code.length) return [];
  const folder = (path: string) => path.split('/').slice(0, -1).join('/');
  const modules = snapshot.filter((file) => /(^|\/)go\.mod$/.test(file.path)).flatMap((file) => { const name = /^module[ \t]+(\S+)/m.exec(file.content)?.[1]; return name ? [{ name, root: folder(file.path) }] : []; });
  const declared = new Map<string, Set<string>>();
  for (const file of code) {
    const of = family(file.path)!;
    for (const match of file.content.matchAll(of === 'go' ? GO_NAME : TYPE)) {
      const key = `${of === 'go' ? `go ${folder(file.path)}` : of} ${match[1]}`;
      declared.set(key, (declared.get(key) ?? new Set()).add(file.path));
    }
  }
  const uses: Array<[string, string]> = [];
  for (const file of code) {
    const of = family(file.path)!, text = file.content.replace(NOTE, ''), used = new Set<string>();
    const take = (key: string) => { const from = declared.get(key); if (from?.size === 1) for (const path of from) if (path !== file.path) used.add(path); };
    if (of === 'go') {
      for (const [word] of text.matchAll(/(?<![\w.])[A-Za-z_]\w*/g)) take(`go ${folder(file.path)} ${word}`);
      for (const match of text.matchAll(/^[ \t]*(?:import[ \t]+)?(?:([\w.]+)[ \t]+)?"([^"\n]+)"[ \t]*$/gm)) {
        const home = modules.find(({ name }) => match[2] === name || match[2]!.startsWith(`${name}/`));
        if (!home) continue;
        const at = [home.root, match[2]!.slice(home.name.length + 1)].filter(Boolean).join('/'), called = match[1] && match[1] !== 'import' ? match[1] : match[2]!.split('/').at(-1)!;
        for (const [, name] of text.matchAll(new RegExp(`\\b${called.replace(/[^\w]/g, '\\$&')}\\.([A-Z]\\w*)`, 'g'))) take(`go ${at} ${name}`);
      }
    } else for (const [word] of text.matchAll(of === 'elixir' || of === 'ruby' ? /[A-Z][\w]*(?:\.[A-Z]\w*)*/g : /\b[A-Z]\w*/g)) take(`${of} ${word}`);
    for (const path of used) uses.push([file.path, path]);
  }
  return uses;
}

/** For each target, the files that use it, then the files that use those, and so on to the end; nearest first. */
export function dependents(snapshot: Snapshot, targets: readonly string[], depth = Infinity): Array<{ target: string; files: string[] }> {
  const all = snapshot.map((file) => file.path);
  const paths = new Set(all);
  const users = new Map<string, string[]>(), names = projectNames(snapshot);
  for (const file of snapshot) for (const imported of importsOf(file, paths, all, names)) users.set(imported, [...(users.get(imported) ?? []), file.path]);
  for (const [user, used] of usesByName(snapshot)) if (!users.get(used)?.includes(user)) users.set(used, [...(users.get(used) ?? []), user]);
  // Those that include a C header use the source file it stands for.
  for (const path of all) {
    const header = /\.(c|cc|cpp|cxx)$/i.test(path) ? all.find((other) => /\.(h|hh|hpp)$/i.test(other) && other.replace(/\.\w+$/, '') === path.replace(/\.\w+$/, '')) : undefined;
    if (header && users.has(header)) users.set(path, [...new Set([...(users.get(path) ?? []), ...users.get(header)!.filter((user) => user !== path)])]);
  }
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

const TEST = /(^|\/)(tests?|__tests?__|spec|specs|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_(test|spec)\.(py|go|rb|exs)$|(Tests?|IT)\.(java|kt|cs|php)$/;
/** What a test is named after: cart for cart.test.ts, test_cart.py, cart_test.go and CartTest.java. */
const subject = (path: string) => path.split('/').at(-1)!.replace(/\.[^.]+$/, '').replace(/\.(test|spec)$|^test_|_(test|spec)$|(Tests?|IT)$/g, '');

/** The tests of each file: those that import it, and those named after it when the name is only its own (Ix's tests map, MIT; written here). */
export function testsFor(snapshot: Snapshot, targets: readonly string[]): Array<{ target: string; files: string[] }> {
  const tests = snapshot.map((file) => file.path).filter((path) => TEST.test(path));
  if (!tests.length) return [];
  const direct = new Map(dependents(snapshot, targets, 1).map((one) => [one.target, one.files]));
  return targets.filter((target) => !TEST.test(target)).flatMap((target) => {
    const only = snapshot.filter((file) => !TEST.test(file.path) && subject(file.path) === subject(target)).length === 1;
    const files = [...new Set([...(direct.get(target) ?? []).filter((path) => TEST.test(path)), ...(only ? tests.filter((path) => subject(path) === subject(target)) : [])])];
    return files.length ? [{ target, files }] : [];
  });
}

// Files a framework, tool or person starts by name, so no import of them is expected.
const STARTED = /(^|\/)(index|main|app|server|cli|manage|wsgi|asgi|setup|conftest|__init__|__main__|middleware|proxy|instrumentation|_app|_document)\.[^/]+$|\.config\.[cm]?[jt]s$|\.(d|stories)\.tsx?$|(^|\/)(pages|routes|api|scripts?|bin|migrations|functions|workers?|public|static|examples?|tools)\/|(^|\/)app\/(.*\/)?(page|layout|route|loading|error|not-found|template|default|global-error|sitemap|robots|manifest|icon|opengraph-image)\.[jt]sx?$/;

/**
 * Files nothing in the project imports and whose name no other file mentions: likely left over. Tests alone do not keep a file
 * in use. (The question of Ix's unused-code report, MIT; written here for whole files.)
 */
export function unusedFiles(snapshot: Snapshot): string[] {
  const all = snapshot.map((file) => file.path), paths = new Set(all), used = new Set<string>(), names = projectNames(snapshot);
  for (const file of snapshot) if (!TEST.test(file.path)) for (const imported of importsOf(file, paths, all, names)) used.add(imported);
  const candidates = all.filter((path) => /\.(tsx?|jsx?|mjs|cjs|vue|svelte|css|scss|py)$/.test(path) && !used.has(path) && !TEST.test(path) && !STARTED.test(path));
  // A file reached in another way (a package script, an HTML page, a path in a string) is named somewhere.
  return candidates.filter((path) => {
    const name = path.split('/').at(-1)!, stem = name.replace(/\.[^.]+$/, '');
    const named = new RegExp(`["'\`/.]${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    return !snapshot.some((file) => file.path !== path && !TEST.test(file.path) && (file.content.includes(name) || named.test(file.content)));
  });
}

/** Names the language, a framework or a runner calls by itself. */
const CALLED = /^(?:default|main|setup|loader|action|middleware|proxy|config|metadata|viewport|revalidate|dynamic|runtime|handler|GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|generate\w+|getServerSideProps|getStatic\w+|__\w+__|test_\w+|Test\w+|[A-Z]\w*(?:Page|Layout))$/;

/** In other languages only what the language itself keeps inside its file or package is judged: the rest may be used from outside. */
const KEPT_INSIDE: Record<string, RegExp> = {
  go: /^func ([a-z_]\w*)[ \t]*[([]/gm,
  rs: /^(?:async |unsafe |const )*fn (\w+)/gm,
  php: /^(?:function (\w+)|[ \t]+(?:static )?private (?:static )?function (\w+))/gm,
  java: /^[ \t]+private (?:static |final |synchronized )*(?:<[^>]+> )?[\w<>[\],.? ]+ (\w+)[ \t]*\(/gm,
  cs: /^[ \t]+private (?:static |async |readonly |unsafe )*[\w<>[\],.?]+ (\w+)[ \t]*(?:<[^>]*>)?\(/gm,
  kt: /^[ \t]*private (?:suspend |inline |tailrec )*fun (?:<[^>]+> )?(?:[\w<>?]+\.)?(\w+)[ \t]*\(/gm,
  swift: /^[ \t]*(?:file)?private (?:static |final |mutating )*func (\w+)/gm,
  dart: /^[ \t]*(?:static )?(?:[\w<>?,]+ )+(_\w+)[ \t]*\([^\n;]*\)[ \t]*(?:async[ \t]*)?(?:\{|=>)/gm,
};
const MARKED = /^[ \t]*(?:@|#?\[)[^\n]*$/;

/**
 * Functions and classes that no other line of the project names, inside files that are in use (the question of codeindex's
 * unused-code report, MIT; written here). A name written anywhere else, even in a string or a test, counts as use.
 */
export function unusedNames(snapshot: Snapshot): Array<{ path: string; line: number; name: string }> {
  const skip = new Set(unusedFiles(snapshot)), uses = new Map<string, number>();
  const code = snapshot.filter((file) => /\.(tsx?|jsx?|mjs|cjs|vue|svelte|py|html|json|ya?ml|md|mdx|go|rs|php|java|cs|kt|swift|dart|xml|xib|storyboard|cshtml|razor)$/.test(file.path));
  for (const file of code) for (const [word] of file.content.matchAll(/[A-Za-z_$][\w$]*/g)) uses.set(word, (uses.get(word) ?? 0) + 1);
  return code.flatMap((file) => {
    const inside = KEPT_INSIDE[/\.(\w+)$/.exec(file.path)?.[1] ?? ''];
    if (inside && !TEST.test(file.path)) return [...file.content.matchAll(inside)].flatMap((match) => {
      const name = match.slice(1).find(Boolean)!, before = file.content.slice(0, match.index).split('\n');
      // A mark above it (@PostConstruct, #[test], [Fact]) means that a framework calls it.
      if (uses.get(name) !== 1 || CALLED.test(name) || name === 'init' || name.startsWith('__') || MARKED.test(before.at(-2) ?? '')) return [];
      return [{ path: file.path, name, line: before.length }];
    });
    // What a package or a started file offers may be used from outside, so its names are not judged.
    if (!/\.(tsx?|jsx?|mjs|cjs|py)$/.test(file.path) || skip.has(file.path) || TEST.test(file.path) || STARTED.test(file.path)) return [];
    const made = file.path.endsWith('.py') ? /^(?:async )?(?:def|class) ([A-Za-z_]\w*)/gm
      : /^(?:export )?(?:async )?(?:function\*? |class |const (?=[\w$]+(?::[^=\n]+)? = (?:async )?(?:function\b|\([^\n]*=>|[\w$]+ =>)))([A-Za-z_$][\w$]*)/gm;
    return [...file.content.matchAll(made)].filter(([, name]) => uses.get(name!) === 1 && !CALLED.test(name!))
      .map((match) => ({ path: file.path, name: match[1]!, line: file.content.slice(0, match.index).split('\n').length }));
  });
}

export function unusedNotes(snapshot: Snapshot): string {
  const names = unusedNames(snapshot);
  return unusedFileNotes(snapshot) + (names.length ? `\n\nFunctions and classes that nothing else in the project names. Read each before removing it:\n${names.slice(0, 80).map((one) => `- ${one.name} in ${one.path}, line ${one.line}`).join('\n')}${names.length > 80 ? `\n- and ${names.length - 80} more` : ''}` : '');
}

function unusedFileNotes(snapshot: Snapshot): string {
  const files = unusedFiles(snapshot);
  return files.length
    ? `Files that nothing in the project imports or names. They are likely left over; read one before removing it, since something outside the project may use it:\n${files.map((path) => `- ${path}`).join('\n')}`
    : 'Every source file is imported or named by another file of the project.';
}

export function dependentNotes(snapshot: Snapshot, targets: readonly string[]): string {
  const lines = dependents(snapshot, targets).map(({ target, files }) =>
    `- ${target} is used by ${files.slice(0, 15).join(', ')}${files.length > 15 ? ` and ${files.length - 15} more` : ''}`);
  const tests = testsFor(snapshot, targets).map(({ target, files }) => `- ${target}: ${files.slice(0, 8).join(', ')}`);
  const covered = tests.length ? `\n\nTests that cover it. Keep them passing, and change one only when the wanted behaviour changes:\n${tests.join('\n')}` : '';
  return !lines.length ? covered.trim() : `Files that depend on what you asked about. Check them before changing a name, a signature or behaviour:\n${lines.join('\n')}${covered}`;
}
