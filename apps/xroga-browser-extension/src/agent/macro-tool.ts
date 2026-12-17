// `macro`: a flow the agent proved works (a batch whose result it verified) is saved under a name for this site and run again later with new values, for the cost of one
// call instead of the many it took to find the way (openbrowser's browser_macro, MIT, and the saved flows of agent-browser, Apache-2.0; written here). A routine holds
// steps with ${name} placeholders and never a secret: a step that types into a password, card or one-time-code field is refused at save time. A run goes through the same
// gates, approvals and checks as batch: nothing here grants anything, and the page is checked again by the agent after the run (a changed page can fail a saved flow).
export const MACROS_KEY = 'xroga_macros_v1';
const MAX_MACROS = 200;
const MAX_STEPS = 2_000;

export interface SavedMacro {
  origin: string;
  name: string;
  savedAt: number;
  /** Placeholder names the routine expects, in the order first used. */
  vars: string[];
  steps: unknown[];
  runs?: number;
}

export const MACRO_TOOL = {
  name: 'macro',
  source: 'agent' as const,
  group: 'acting' as const,
  description:
    'Keep a batch that worked as a named routine for this site and run it again later with new values. A routine of reads that need the person\'s session, with steps like {"session_get":"/api/items?q=${term}","expect":["items"]}, is replayed as one same-site GET each from the open page of the site, with no clicking, and says so when the answer no longer has the expected keys. A routine of public reads only, with steps like {"http_get":"https://host/path?q=${term}"}, is replayed over plain HTTP with no page opened (much faster; values are URL-encoded). action save: name and steps (a batch\'s steps, with ${name} placeholders where the values change; never secrets). action run: name and vars ({name: value}). action list shows this site\'s routines; action delete removes one. A run is a batch: the same checks and approvals apply, and you verify the result after it.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['save', 'run', 'list', 'delete'] },
      name: { type: 'string', maxLength: 80 },
      steps: { type: 'array', maxItems: MAX_STEPS, items: { type: 'object' } },
      vars: { type: 'object', description: 'run: the values for the placeholders' },
    },
    required: ['action'],
    additionalProperties: false,
  },
};

const SECRET = /pass(?:word|code|phrase)?\b|\bpwd\b|\botp\b|one[- ]time|verification code|\bcvv\b|\bcvc\b|card number|security code|\bssn\b|\biban\b|\bpin\b/i;
const PLACEHOLDER = /\$\{([A-Za-z][A-Za-z0-9_]{0,40})\}/g;
/** Placeholders that belong to batch's own foreach: they stay as they are. */
const BATCH_OWN = new Set(['item', 'index']);

function walk(value: unknown, visit: (key: string, v: unknown) => void, key = ''): void {
  visit(key, value);
  if (Array.isArray(value)) value.forEach(v => walk(v, visit, key));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, visit, k);
}

/** The placeholder names a set of steps uses (except batch's own item and index), in first-use order. */
export function placeholdersOf(steps: unknown[]): string[] {
  const seen: string[] = [];
  walk(steps, (_k, v) => {
    if (typeof v !== 'string') return;
    for (const m of v.matchAll(PLACEHOLDER)) if (!BATCH_OWN.has(m[1]!) && !seen.includes(m[1]!)) seen.push(m[1]!);
  });
  return seen;
}

/**
 * A routine made only of public reads, each step {"http_get": "https://host/path?q=${term}"}: it is replayed over plain HTTP, with no page opened, which is far
 * faster than driving the site again (the saved flows of agent-browser, Apache-2.0, replayed over HTTP first; written here). Null when the steps are not all of this form.
 */
export function httpUrlsOf(steps: unknown[]): string[] | null {
  const urls: string[] = [];
  for (const s of steps) {
    const u = s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length === 1 ? (s as Record<string, unknown>).http_get : undefined;
    if (typeof u !== 'string') return null;
    urls.push(u);
  }
  return urls;
}

/**
 * A routine made of reads that need the person's own session, each step {"session_get": "/api/items?q=${term}", "expect": ["items", "total"]}: it is replayed as one GET from inside the
 * page of the site (the page's cookies are the person's, so no key is kept), far faster than driving the screen again. "expect" names the top-level or dotted keys the answer must still
 * have: when the site changes its API the answer no longer fits and the routine says so instead of passing a different answer on as the old one (the rot check of FSB's learned recipes,
 * MIT; written here). Null when the steps are not all of this form.
 */
export function sessionGetsOf(steps: unknown[]): Array<{ path: string; expect: string[] }> | null {
  const out: Array<{ path: string; expect: string[] }> = [];
  for (const s of steps) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
    const o = s as Record<string, unknown>;
    const keys = Object.keys(o).filter(k => k !== 'expect');
    if (keys.length !== 1 || keys[0] !== 'session_get' || typeof o.session_get !== 'string') return null;
    const expect = Array.isArray(o.expect) ? o.expect.filter((e): e is string => typeof e === 'string' && /^[A-Za-z0-9_.$-]{1,80}$/.test(e)).slice(0, 40) : [];
    out.push({ path: o.session_get, expect });
  }
  return out;
}

/** Why session_get steps cannot be kept: not a path on the site itself, or a credential in the address. */
export function sessionRefusalFor(gets: Array<{ path: string }>, origin: string): string | null {
  for (const g of gets) {
    let u: URL;
    try { u = new URL(g.path, origin); } catch { return `a session_get step must be a path on the site (got "${g.path.slice(0, 60)}")`; }
    if (u.origin !== new URL(origin).origin) return `a session_get step stays on the site of the routine (${origin}); "${g.path.slice(0, 60)}" leaves it`;
    if (SECRET_QUERY.test(u.search) || u.username || u.password) return 'an address with a key, token, password or login in it is never kept in a routine: the person\'s session is used instead';
  }
  return null;
}

/** The JSON of a same-site fetch answer (diagnostics kind fetch prints the body after a marker line, inside the page-content boundary), or undefined when it is not JSON. */
export function jsonOfFetchText(text: string): unknown {
  const body = /body \(secrets hidden\):\r?\n([\s\S]*)$/.exec(text)?.[1] ?? '';
  const cut = body.replace(/\r?\n?<<<end-page-content[\s\S]*$/, '').trim();
  try { return JSON.parse(cut); } catch { return undefined; }
}

/** The expected keys that the answer lacks (a dotted path is followed through objects, and through the first item of a list). */
export function missingShape(body: unknown, expect: string[]): string[] {
  const has = (node: unknown, path: string[]): boolean => {
    if (!path.length) return true;
    const n = Array.isArray(node) ? node[0] : node;
    if (!n || typeof n !== 'object') return false;
    const [head, ...rest] = path;
    return head! in (n as Record<string, unknown>) && has((n as Record<string, unknown>)[head!], rest);
  };
  return expect.filter(e => !has(body, e.split('.')));
}

const SECRET_QUERY = /[?&;](?:[a-z_]*(?:key|token|secret|password|passwd|auth|session|sig|signature)[a-z_]*)=/i;

/** Why a set of http_get steps cannot be kept: not a public https address, or a credential in the address. */
export function httpRefusalFor(urls: string[]): string | null {
  for (const u of urls) {
    if (!/^https:\/\//i.test(u)) return `an http_get step must be a public https address (got "${u.slice(0, 60)}")`;
    if (SECRET_QUERY.test(u) || /\/\/[^/]*@/.test(u)) return 'an address with a key, token, password or login in it is never kept in a routine; use a connected app for anything that needs a credential';
  }
  return null;
}

/** Why a set of steps cannot be kept, or null: nothing to run, too long, or a step that handles a secret. */
export function refusalFor(steps: unknown): string | null {
  if (!Array.isArray(steps) || !steps.length) return 'steps is a non-empty list, as for batch';
  if (steps.length > MAX_STEPS) return `a routine holds at most ${MAX_STEPS} steps`;
  let bad: string | null = null;
  walk(steps, (_k, v) => {
    if (bad || !v || typeof v !== 'object' || Array.isArray(v)) return;
    const o = v as Record<string, unknown>;
    const target = o.target as Record<string, unknown> | undefined;
    const label = `${typeof target?.name === 'string' ? target.name : ''} ${typeof target?.role === 'string' ? target.role : ''} ${typeof o.label === 'string' ? o.label : ''}`;
    if (SECRET.test(label) && ('value' in o || 'text' in o)) bad = `a step enters a value into a field called "${label.trim().slice(0, 40)}": secrets and codes are never kept in a routine; ask the person to enter them when the routine reaches that step`;
  });
  return bad;
}

/** The steps with each ${name} replaced by its value (JSON-safe); a name without a value is an error, so nothing runs half-filled. */
export function expandVars(steps: unknown[], vars: Record<string, unknown>, encode = false): { ok: true; steps: unknown[] } | { ok: false; missing: string[] } {
  const missing = placeholdersOf(steps).filter(n => !(n in vars));
  if (missing.length) return { ok: false, missing };
  const json = JSON.stringify(steps).replace(PLACEHOLDER, (whole, name: string) => {
    if (BATCH_OWN.has(name)) return whole;
    return JSON.stringify(encode ? encodeURIComponent(String(vars[name] ?? '')) : String(vars[name] ?? '')).slice(1, -1);
  });
  return { ok: true, steps: JSON.parse(json) as unknown[] };
}

async function load(): Promise<SavedMacro[]> {
  try {
    const v = (await chrome.storage.local.get(MACROS_KEY))[MACROS_KEY];
    return Array.isArray(v) ? (v as SavedMacro[]) : [];
  } catch {
    return [];
  }
}

export async function macrosFor(origin: string): Promise<SavedMacro[]> {
  return (await load()).filter(m => m.origin === origin);
}

export async function saveMacro(m: SavedMacro): Promise<void> {
  try {
    const list = (await load()).filter(x => !(x.origin === m.origin && x.name.toLowerCase() === m.name.toLowerCase()));
    list.unshift(m);
    await chrome.storage.local.set({ [MACROS_KEY]: list.slice(0, MAX_MACROS) });
  } catch {
    /* a routine that cannot be kept is still usable in this run through batch */
  }
}

export async function deleteMacro(origin: string, name: string): Promise<boolean> {
  const list = await load();
  const next = list.filter(x => !(x.origin === origin && x.name.toLowerCase() === name.toLowerCase()));
  if (next.length === list.length) return false;
  await chrome.storage.local.set({ [MACROS_KEY]: next });
  return true;
}

export async function countRun(origin: string, name: string): Promise<void> {
  const list = await load();
  const m = list.find(x => x.origin === origin && x.name.toLowerCase() === name.toLowerCase());
  if (!m) return;
  m.runs = (m.runs ?? 0) + 1;
  await chrome.storage.local.set({ [MACROS_KEY]: list }).catch(() => undefined);
}

export function describeMacro(m: SavedMacro): string {
  return `- "${m.name}" (${m.steps.length} steps${m.vars.length ? `; values: ${m.vars.join(', ')}` : ''}${m.runs ? `; run ${m.runs} time${m.runs === 1 ? '' : 's'}` : ''})`;
}
