/**
 * Problems that running a build does not show: unreadable settings files, and a secret key written into the code,
 * which everyone who opens the app could read.
 */
import type { BuildFiles } from './loop';

const SECRETS = /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|sk_live_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|xox[baprs]-[A-Za-z0-9-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sb_secret_[A-Za-z0-9_-]{20,}/g;

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
/** Supabase's older admin key is a token that says its own role. */
const adminKey = (token: string) => {
  try { return atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')).includes('"service_role"'); } catch { return false; }
};
const secretsIn = (body: string) => [...(body.match(SECRETS) ?? []), ...(body.match(JWT) ?? []).filter(adminKey)];

/** Tables the public key could read and change by anyone, because row level security was never turned on. */
function openTables(sql: string): string[] {
  const bare = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/"/g, '').toLowerCase();
  const names = (pattern: RegExp) => Array.from(bare.matchAll(pattern), (match) => match[1]!.replace(/^public\./, ''));
  const guarded = new Set(names(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w.]+)\s+enable\s+row\s+level\s+security/g));
  return names(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w.]+)/g).filter((name) => !name.includes('.') && !guarded.has(name));
}

/** Links and routes with no router around them crash the page they are on, which may not be the one that is opened. */
function missingRouter(files: BuildFiles): string[] {
  const scripts = Object.entries(files).filter(([name]) => /\.(?:tsx|ts|jsx|js)$/i.test(name) && !/\.test\./i.test(name));
  if (scripts.some(([, body]) => /<(?:BrowserRouter|HashRouter|MemoryRouter|Router|StaticRouter|RouterProvider)\b|createElement\(\s*\w*Router/.test(body))) return [];
  const user = scripts.find(([, body]) => /from\s+['"]react-router(?:-dom)?['"]/.test(body) && /<(?:Link|NavLink|Routes|Navigate)\b|\buse(?:Navigate|Location|Params|SearchParams)\(/.test(body));
  return user ? [`${user[0]} uses links or routes from react-router, but no router is set up. Wrap the app in HashRouter.`] : [];
}

export function staticProblems(files: BuildFiles, base: BuildFiles = {}): string[] {
  const problems: string[] = missingRouter(files);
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
    // Lighthouse's first mobile audit: without this tag a phone shows the page zoomed out.
    if (/\.html?$/i.test(name) && /<head[\s>]/i.test(body) && /<body[\s>]/i.test(body) && !/<meta[^>]+name\s*=\s*["']?viewport/i.test(body)
      && base[name] === undefined) problems.push(`${name} has no viewport tag, so phones show it zoomed out. Add one to its head.`);
    const before = new Set(secretsIn(base[name] ?? ''));
    if (secretsIn(body).some((found) => !before.has(found))) problems.push(`${name} has a secret key written into it. Remove it; secrets must never be in code the app ships.`);
  }
  return problems;
}
