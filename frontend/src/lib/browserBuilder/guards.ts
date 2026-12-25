/**
 * Problems that running a build does not show: unreadable settings files, and a secret key written into the code,
 * which everyone who opens the app could read.
 */
import type { BuildFiles } from './loop';

const SECRETS = /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|sk_live_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|xox[baprs]-[A-Za-z0-9-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sb_secret_[A-Za-z0-9_-]{20,}|rk_live_[A-Za-z0-9]{16,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36}|SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}|GOCSPX-[A-Za-z0-9_-]{24,}|https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]{6,}\/B[A-Z0-9]{6,}\/[A-Za-z0-9]{20,}|\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g;

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
/** Supabase's older admin key is a token that says its own role. */
const adminKey = (token: string) => {
  try { return atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')).includes('"service_role"'); } catch { return false; }
};
const secretsIn = (body: string) => [...(body.match(SECRETS) ?? []), ...(body.match(JWT) ?? []).filter(adminKey)];

/** Files that hold a real secret key, so they are not sent to a repository. */
export const filesWithSecrets = (files: BuildFiles): string[] => Object.keys(files).filter((name) => secretsIn(files[name]!).length > 0);

/** Tables the public key could read and change by anyone, because row level security was never turned on. */
function openTables(sql: string): string[] {
  const bare = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/"/g, '').toLowerCase();
  const names = (pattern: RegExp) => Array.from(bare.matchAll(pattern), (match) => match[1]!.replace(/^public\./, ''));
  const guarded = new Set(names(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w.]+)\s+enable\s+row\s+level\s+security/g));
  return names(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w.]+)/g).filter((name) => !name.includes('.') && !guarded.has(name));
}

/** More of what Supabase's database linter reports: ways round row level security that a table check does not see. */
function weakSql(sql: string): string[] {
  const bare = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').toLowerCase();
  const found: string[] = [];
  // A function body holds its own semicolons, so it is set aside before statements are split.
  const statements = bare.replace(/(\$\w*\$)[\s\S]*?\1/g, "''").split(';');
  for (const statement of statements) {
    const policy = /create\s+policy\s+("[^"]*"|\S+)\s+on\s+([\w."]+)/.exec(statement);
    // Anyone adding a row can be meant (a contact form); anyone changing or removing every row is not.
    if (policy && !/\bfor\s+(?:select|insert)\b/.test(statement) && !/\bto\s+service_role\b/.test(statement)
      && /(?:using|with\s+check)\s*\(\s*true\s*\)/.test(statement)) found.push(`lets anyone change or delete every row of “${policy[2]}” (policy ${policy[1]} allows true)`);
    const view = /create\s+(?:or\s+replace\s+)?view\s+([\w."]+)/.exec(statement);
    if (view && !/security_invoker\s*=\s*(?:true|on|1)/.test(statement)) found.push(`creates the view “${view[1]}” that skips row level security; add with (security_invoker = true)`);
    const definer = /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)/.exec(statement);
    if (definer && /security\s+definer/.test(statement) && !/set\s+search_path/.test(statement)) found.push(`has the security definer function “${definer[1]}” without set search_path, so it can be made to run another table’s code`);
  }
  return found;
}

/** Links and routes with no router around them crash the page they are on, which may not be the one that is opened. */
function missingRouter(files: BuildFiles): string[] {
  const scripts = Object.entries(files).filter(([name]) => /\.(?:tsx|ts|jsx|js)$/i.test(name) && !/\.test\./i.test(name));
  if (scripts.some(([, body]) => /<(?:BrowserRouter|HashRouter|MemoryRouter|Router|StaticRouter|RouterProvider)\b|createElement\(\s*\w*Router/.test(body))) return [];
  const user = scripts.find(([, body]) => /from\s+['"]react-router(?:-dom)?['"]/.test(body) && /<(?:Link|NavLink|Routes|Navigate)\b|\buse(?:Navigate|Location|Params|SearchParams)\(/.test(body));
  return user ? [`${user[0]} uses links or routes from react-router, but no router is set up. Wrap the app in HashRouter.`] : [];
}

const SCRIPT = /\.(?:tsx|ts|jsx|js|mjs)$/i;
const bare = (body: string) => body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** What a file exports by name, or undefined when that cannot be told for certain from its text. */
function exported(body: string): Set<string> | undefined {
  const text = bare(body);
  if (/\bmodule\.exports\b|\bexports\.\w|export\s*=|export\s*\*\s*from|export\s+(?:declare\s+)?(?:const|let|var)\s*[{[]|export\s+(?:const|let|var)\s[^;\n]*,\s*\w+\s*=/.test(text)) return;
  const names = new Set<string>();
  for (const match of text.matchAll(/export\s+(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(?:function\s*\*?|class|const\s+enum|const|let|var|type|interface|enum|namespace)\s+([A-Za-z_$][\w$]*)/g)) names.add(match[1]!);
  for (const match of text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const part of match[1]!.split(',')) { const name = part.trim().split(/\s+as\s+/).pop()!.trim(); if (name) names.add(name); }
  }
  for (const match of text.matchAll(/export\s*\*\s*as\s+([\w$]+)/g)) names.add(match[1]!);
  if (/export\s+default\b/.test(text)) names.add('default');
  return names;
}

/** The project file an import points at. */
function imported(files: BuildFiles, from: string, spec: string): string | undefined {
  if (!spec.startsWith('.') && !spec.startsWith('@/')) return;
  const parts = spec.startsWith('@/') ? ['src'] : from.split('/').slice(0, -1);
  for (const step of spec.replace(/^@\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
  const path = parts.join('/');
  return ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '/index.tsx', '/index.ts', '/index.js'].map((end) => path + end).find((name) => files[name] !== undefined && SCRIPT.test(name));
}

/**
 * A name imported from a project file that does not export it: the type error a model makes most across files, and one
 * that only shows when that screen is opened (Dyad finds it with a type check after each edit).
 */
function missingExports(files: BuildFiles, base: BuildFiles): string[] {
  const problems: string[] = [];
  for (const [name, body] of Object.entries(files)) {
    if (!SCRIPT.test(name)) continue;
    for (const match of bare(body).matchAll(/^\s*import\s+(?!type\s)([\w$]+\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"]([^'"]+)['"]/gm)) {
      const target = imported(files, name, match[3]!);
      if (!target || (body === base[name] && files[target] === base[target])) continue;
      const has = exported(files[target]!);
      if (!has) continue;
      const wanted = [...(match[1] ? ['default'] : []), ...(match[2] ?? '').split(',').map((part) => part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]!).filter(Boolean)];
      for (const item of wanted.filter((one) => !has.has(one))) {
        problems.push(item === 'default' ? `${name} imports a default from ${target}, which has no default export.` : `${name} imports “${item}” from ${target}, which does not export it.`);
      }
    }
  }
  return problems;
}

const IMPORTS = /(?:^|[;\s])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]|\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/gm;
const PY_NEAR = /^[ \t]*from\s+(\.+)([A-Za-z_][\w.]*)\s+import\b/gm;
/** What a tool writes when the project is set up or built is not in the repository, and that is no mistake. */
const MADE_LATER = /(?:^|\/)(?:\+types|\$types|\.[\w-]+|dist|build|out|gen|generated|__generated__|_generated)(?:\/|$)|[._-]?generated\b/i;
/** The outline of a repository this long may have left names out, so what it does not name may still exist. */
const WHOLE_OUTLINE = 55_000;

/**
 * An import of a project file that is not there: never written, or deleted while others still use it. A preview shows this by
 * itself; this is for a project that cannot run in the browser. `outline` names the files of the repository that were not opened.
 */
export function missingImports(files: BuildFiles, base: BuildFiles = {}, outline = ''): string[] {
  const listed = new Set([...Object.keys(files), ...Array.from(outline.matchAll(/^- (.+)$/gm), (match) => match[1]!.trim())]);
  const near = (from: string, steps: string[]) => {
    const at = from.split('/').slice(0, -1);
    for (const step of steps) { if (step === '..') at.pop(); else if (step && step !== '.') at.push(step); }
    return at.join('/');
  };
  const wantedBy = (name: string, body: string): Array<{ said: string; forms: string[] }> => {
    if (/\.py$/i.test(name)) {
      return Array.from(body.matchAll(PY_NEAR), ([, dots = '', rest = '']) => {
        const path = near(name, [...Array<string>(dots.length - 1).fill('..'), ...rest.split('.')]);
        return { said: dots + rest, forms: [`${path}.py`, `${path}.pyi`, `${path}/`] };
      });
    }
    if (!/\.(?:tsx?|jsx?|mts|cts|mjs|cjs)$/i.test(name) || /\.d\.ts$/i.test(name)) return [];
    return Array.from(bare(body).matchAll(IMPORTS), (match) => (match[1] ?? match[2] ?? match[3])!)
      // Pictures, styles and other files need not be named in the outline, so only code is looked for.
      .filter((said) => /^\.{1,2}(?:\/|$)/.test(said) && !/[?!]/.test(said) && (!/\.[a-z0-9]+$/i.test(said) || /\.[mc]?[jt]sx?$/i.test(said)))
      .map((said) => {
        const path = near(name, said.split('/')), stem = path.replace(/\.[mc]?jsx?$/i, '');
        return { said, forms: [path, ...[path, stem].flatMap((one) => ['.', '/index.'].map((end) => one + end))] };
      });
  };
  // "x." stands for x with any ending, "x/" for anything inside x.
  const all = [...listed], there = (forms: string[], names: readonly string[]) => forms.some((form) => (/[./]$/.test(form) ? names.some((one) => one.startsWith(form)) : names.includes(form)));
  const problems = new Set<string>(), gone = Object.keys(base).filter((name) => files[name] === undefined);
  for (const [name, body] of Object.entries(files)) {
    const before = body === base[name] ? undefined : new Set(wantedBy(name, base[name] ?? '').map((one) => one.said));
    if (!before && !gone.length) continue;
    for (const { said, forms } of wantedBy(name, body)) {
      if (there(forms, all)) continue;
      if (there(forms, gone)) problems.add(`${name} imports ${said}, which was deleted. Put it back, or change the import.`);
      else if (before && !before.has(said) && outline.length < WHOLE_OUTLINE && !MADE_LATER.test(forms[0]!)) problems.add(`${name} imports ${said}, which was never written. Write it, or change the import.`);
    }
  }
  return [...problems];
}

/** A database call whose statement is written right there, in any of the three quoting styles. */
const SQL_CALL = /(?:\.|->|::|\b)(?:query|execute|executemany|exec|prepare|raw|rawQuery|all|get|run|\$queryRawUnsafe|\$executeRawUnsafe|mysqli_query|pg_query)\s*\(\s*(?:\$\w+\s*,\s*)?(f?)(`|"|')((?:\\.|(?!\2)[\s\S])*)\2(\s*[+.]\s*(?=[$\w]))?/g;
const STATEMENT = /^\s*(?:select|insert\s+into|update|delete\s+from|with)\b/i;

/**
 * A value pasted into a SQL statement instead of passed beside it, which lets anyone who types into a form read or
 * change the database (Appsmith generates its queries this way; a built app must not). Only a value position counts:
 * inside quotes, or straight after a comparison. Placeholders, lists of placeholders and tagged sql templates are fine.
 */
function pastedIntoSql(body: string): number {
  let count = 0;
  for (const [, python, quote, text = '', joined] of bare(body).matchAll(SQL_CALL)) {
    if (!STATEMENT.test(text)) continue;
    const value = quote === '`' ? /(?:'%?|=|<|>|\blike)\s*\$\{/i
      : python ? /(?:'%?|=|<|>|\blike)\s*\{(?!\{)/i
        : quote === '"' ? /(?:'%?|=|<|>|\blike)\s*\{?\$[A-Za-z_]/i : undefined;
    if (value?.test(text) || (joined && /(?:'%?|=|<|>|\blike)\s*$/i.test(text))) count += 1;
  }
  return count;
}

/** A setting whose name says it is secret, given a prefix that puts it in the page anyone can read (Infisical's rule). */
const PUBLIC_SECRET = /\b(?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|PUBLIC)_\w*(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD)\w*/;
const plainSql = (text: string) => text.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
/** Quoted text is data, not a statement, unless it is what an EXECUTE runs. */
const statements = (text: string) => plainSql(text).replace(/(\bexecute\s+(?:format\s*\(\s*)?)?'((?:[^']|'')*)'/gi, (_all, run: string | undefined, held: string) => (run ? `${run} ${held} ` : "''"));
const count = (text: string, pattern: RegExp) => Array.from(statements(text).matchAll(pattern)).length;
const SQL_NAME = '(?:"[^"]+"|[\\w$]+)(?:\\s*\\.\\s*(?:"[^"]+"|[\\w$]+))?';
/** Postgres takes "alter table t drop email" for "drop column email", so the word COLUMN cannot be waited for (Supabase's own check knows this). */
const DROPS_COLUMN = new RegExp(`\\balter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${SQL_NAME}\\s(?:[^;]*?,)?\\s*drop\\s+(?!constraint\\b)["\\w]`, 'gi');
/** A required column added with no default fails on every table that already has rows. */
const NEEDS_DEFAULT = /\badd\s+(?:column\s+)?(?!constraint\b)[\w"]+(?![^,;]*\bdefault\b)[^,;]*?\bnot\s+null\b(?![^,;]*\bdefault\b)/gi;
const DELETES: Array<[RegExp, string]> = [[/\bdrop\s+table\b/gi, 'removes a table'], [DROPS_COLUMN, 'removes a column'], [/\btruncate\b/gi, 'empties a table'],
  [/\bdelete\s+from\s+[\w."]+\s*(?=;|$)/gi, 'deletes every row of a table'], [new RegExp(`(?:^|;)\\s*update\\s+(?:only\\s+)?${SQL_NAME}\\s+(?:(?:as\\s+)?[\\w"]+\\s+)?set\\b(?![^;]*\\bwhere\\b)`, 'gi'), 'changes every row of a table'], [/\balter\s+column\s+[\w"]+\s+(?:set\s+data\s+)?type\b/gi, 'changes the type of a column']];

/** What a database change will do to data already there, told to the reader, who may well have asked for it. */
export function dataWarnings(files: BuildFiles, base: BuildFiles = {}): string[] {
  return Object.entries(files).filter(([name, body]) => /\.sql$/i.test(name) && !/^tests\//.test(name) && body !== base[name] && Object.keys(base).length)
    .flatMap(([name, body]) => DELETES.filter(([pattern]) => count(body, pattern) > count(base[name] ?? '', pattern))
      .map(([, words]) => `${name} ${words}. Back up the data before running it.`));
}

export function staticProblems(files: BuildFiles, base: BuildFiles = {}): string[] {
  const problems: string[] = [...missingRouter(files), ...missingExports(files, base)];
  for (const [name, body] of Object.entries(files)) {
    if (body === base[name]) continue;
    if (/\.json$/i.test(name) && !/(^|\/)(tsconfig|jsconfig)[^/]*\.json$|(^|\/)\.vscode\//i.test(name)) {
      try { JSON.parse(body); } catch { problems.push(`${name} is not valid JSON.`); }
    }
    if (/\.sql$/i.test(name) && (name === 'supabase.sql' || /(^|\/)supabase\//.test(name))) {
      const before = new Set(openTables(base[name] ?? ''));
      for (const table of openTables(body).filter((item) => !before.has(item))) {
        problems.push(`${name} creates the table “${table}” without row level security, so anyone with the app could read and change every row. Enable it and add policies for who may do what.`);
      }
    }
    if (/\.sql$/i.test(name) && (name === 'supabase.sql' || /(^|\/)supabase\//.test(name))) {
      const before = new Set(weakSql(base[name] ?? ''));
      for (const item of weakSql(body).filter((one) => !before.has(one))) problems.push(`${name} ${item}.`);
    }
    // Lighthouse's first mobile audit: without this tag a phone shows the page zoomed out.
    if (/\.html?$/i.test(name) && /<head[\s>]/i.test(body) && /<body[\s>]/i.test(body) && !/<meta[^>]+name\s*=\s*["']?viewport/i.test(body)
      && base[name] === undefined) problems.push(`${name} has no viewport tag, so phones show it zoomed out. Add one to its head.`);
    if (/\.(?:tsx|ts|jsx|js|mjs|py|php)$/i.test(name) && pastedIntoSql(body) > pastedIntoSql(base[name] ?? '')) {
      problems.push(`${name} builds a SQL statement by pasting a value into the text, so anyone could change the query. Pass values as query parameters (placeholders), and choose column or table names from a fixed list.`);
    }
    if (/\.sql$/i.test(name) && count(body, NEEDS_DEFAULT) > count(base[name] ?? '', NEEDS_DEFAULT) && /\balter\s+table\b/i.test(body)) {
      problems.push(`${name} adds a required column with no default, which fails on a table that already has rows. Give it a default.`);
    }
    if (PUBLIC_SECRET.test(body) && !PUBLIC_SECRET.test(base[name] ?? '')) {
      problems.push(`${name} puts a secret setting (${PUBLIC_SECRET.exec(body)![0]}) where anyone can read it. Use it only on the server, under a name with no public prefix.`);
    }
    const before = new Set(secretsIn(base[name] ?? ''));
    if (secretsIn(body).some((found) => !before.has(found))) problems.push(`${name} has a secret key written into it. Remove it; secrets must never be in code the app ships.`);
  }
  return problems;
}
