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

function importsOf(file: { path: string; content: string }, paths: ReadonlySet<string>, all: readonly string[]): string[] {
  const found = new Set<string>();
  // An alias such as @/lib/x is matched by the end of the path; more than one match is too uncertain to report.
  const bySuffix = (names: string[]) => {
    for (const name of names) {
      const hits = all.filter((path) => path === name || path.endsWith('/' + name));
      if (hits.length === 1) return found.add(hits[0]!);
    }
    return found;
  };
  const forms = (base: string, extensions: string[]) => [base, ...extensions.map((e) => base + e), ...extensions.map((e) => `${base}/index${e}`)];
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
    }
  }
  found.delete(file.path);
  return [...found];
}

/** For each target, the files that import it, then the files that import those. */
export function dependents(snapshot: Snapshot, targets: readonly string[], depth = 2): Array<{ target: string; files: string[] }> {
  const all = snapshot.map((file) => file.path);
  const paths = new Set(all);
  const users = new Map<string, string[]>();
  for (const file of snapshot) for (const imported of importsOf(file, paths, all)) users.set(imported, [...(users.get(imported) ?? []), file.path]);
  return targets.filter((target) => users.has(target)).map((target) => {
    const seen = new Set([target]);
    let edge = [target];
    for (let step = 0; step < depth; step++) {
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
  const all = snapshot.map((file) => file.path), paths = new Set(all), used = new Set<string>();
  for (const file of snapshot) if (!TEST.test(file.path)) for (const imported of importsOf(file, paths, all)) used.add(imported);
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

/**
 * Functions and classes that no other line of the project names, inside files that are in use (the question of codeindex's
 * unused-code report, MIT; written here). A name written anywhere else, even in a string or a test, counts as use.
 */
export function unusedNames(snapshot: Snapshot): Array<{ path: string; line: number; name: string }> {
  const skip = new Set(unusedFiles(snapshot)), uses = new Map<string, number>();
  const code = snapshot.filter((file) => /\.(tsx?|jsx?|mjs|cjs|vue|svelte|py|html|json|ya?ml|md|mdx)$/.test(file.path));
  for (const file of code) for (const [word] of file.content.matchAll(/[A-Za-z_$][\w$]*/g)) uses.set(word, (uses.get(word) ?? 0) + 1);
  return code.flatMap((file) => {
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
