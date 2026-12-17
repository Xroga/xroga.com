// Builds the site operations roadmap (src/agent/data/siteops-index.json) from FSB's catalog (github.com/fullselfbrowsing/FSB, MIT), which imported the plugin metadata of OpenTabs
// (github.com/opentabs-dev/opentabs, MIT, pinned in vendor/opentabs-snapshot/_provenance.json):
//   node scripts/build-siteops-index.mjs <FSB checkout> <40-hex FSB commit sha>
// For each web app: its hosts, and each operation with what it does, whether it only reads (read) or changes something (write), the inputs, and a best-effort hint of the
// first internal path its plugin source calls. The roadmap tells the agent which in-session API calls exist for the site it is on; it is guidance, not a bypass: a read is made with the
// person's own session through the same-site fetch, a write is never made from here (the page's own screen does it, with the usual approval).
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [root, sha] = process.argv.slice(2);
if (!root || !/^[a-f0-9]{40}$/.test(sha ?? '')) {
  console.error('usage: node scripts/build-siteops-index.mjs <FSB checkout> <40-hex sha>');
  process.exit(2);
}
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const dir = join(root, 'catalog', 'descriptors');
const snap = join(root, 'vendor', 'opentabs-snapshot');
const prov = JSON.parse(readFileSync(join(snap, '_provenance.json'), 'utf8'));
const apps = new Map();
let hints = 0;
let total = 0;

// the first quoted path or address a tool's source passes to its API helper
function hintFrom(source) {
  if (!source) return '';
  const body = source.slice(source.indexOf('handle'));
  const m =
    /\b(?:api[A-Za-z]*|fetch[A-Za-z]*|graphql[A-Za-z]*|request[A-Za-z]*|get[A-Z][A-Za-z]*Api|post[A-Za-z]*)\s*(?:<[^()]*?>)?\s*\(\s*(?:['"`](GET|POST|PUT|PATCH|DELETE)['"`]\s*,\s*)?(['"`])((?:\/|https?:\/\/)?[A-Za-z0-9_\-./{}$:?=&%]+?)\2/.exec(body);
  if (!m) return '';
  const path = m[3].replace(/\$\{[^}]*\}/g, '{x}');
  if (path.length < 2 || /^\s*$/.test(path)) return '';
  return `${m[1] ? m[1] + ' ' : ''}${path}`.slice(0, 140);
}

// the API base paths a plugin names in its own helper files (const API_BASE = '/v0.3', API_PATH = '/w/api.php'...)
const bases = new Map();
function basesOf(plugin) {
  if (bases.has(plugin)) return bases.get(plugin);
  const found = new Set();
  const src = join(snap, 'plugins', plugin, 'src');
  if (existsSync(src)) for (const file of readdirSync(src)) {
    if (!file.endsWith('.ts')) continue;
    const text = readFileSync(join(src, file), 'utf8');
    for (const m of text.matchAll(/(?:const|let)\s+\w*(?:BASE|API_PATH|API_URL|ENDPOINT|API_ROOT)\w*\s*(?::\s*string\s*)?=\s*['"`]((?:\/|https?:\/\/)[A-Za-z0-9_\-./:{}$]*)['"`]/gi)) if (m[1].length > 1) found.add(m[1]);
  }
  const list = [...found].slice(0, 3);
  bases.set(plugin, list);
  return list;
}

for (const f of readdirSync(dir)) {
  if (!f.endsWith('.json') || f.startsWith('_')) continue;
  let d;
  try { d = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { continue; }
  if (!d.slug || !d.service || !d.description) continue;
  const [app, op] = [d.slug.split('.')[0], d.slug.split('.').slice(1).join('.')];
  const sideEffect = d.sideEffectClass === 'read' ? 'read' : 'write';
  const props = d.params?.properties ?? {};
  const req = new Set(d.params?.required ?? []);
  const params = Object.entries(props).slice(0, 12).map(([k, v]) => `${k}${req.has(k) ? '*' : ''}${v?.description ? ` (${clean(v.description).slice(0, 50)})` : ''}`);
  let hint = '';
  const sp = d.provenance?.sourcePath;
  if (sp && d.provenance?.source === 'opentabs' && /^plugins\/[\w.-]+\//.test(sp)) {
    const file = join(snap, sp);
    if (existsSync(file)) hint = hintFrom(readFileSync(file, 'utf8'));
  }
  total++;
  if (hint) hints++;
  const a = apps.get(app) ?? { hosts: new Set(), ops: [], base: [] };
  const plugin = /^plugins\/([\w.-]+)\//.exec(sp ?? '')?.[1];
  if (plugin) for (const b of basesOf(plugin)) if (!a.base.includes(b)) a.base.push(b);
  a.hosts.add(String(d.service).toLowerCase());
  a.ops.push([op || d.slug, clean(d.description).slice(0, 200), sideEffect, params.join('; '), hint]);
  apps.set(app, a);
}

const out = {
  repo: 'fullselfbrowsing/FSB',
  sha,
  upstream: `opentabs-dev/opentabs@${prov.sha ?? ''}`,
  count: total,
  apps: Object.fromEntries([...apps.entries()].sort().map(([k, v]) => [k, { h: [...v.hosts].sort(), ...(v.base.length ? { b: v.base.slice(0, 3) } : {}), o: v.ops.sort((x, y) => x[0].localeCompare(y[0])) }])),
};
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(resolve(here, '../src/agent/data/siteops-index.json'), JSON.stringify(out));
console.log(`apps ${apps.size}, operations ${total}, with a path hint ${hints} (${Math.round((hints / total) * 100)}%)`);
