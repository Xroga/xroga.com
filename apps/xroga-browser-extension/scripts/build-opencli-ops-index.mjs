// Builds the second site operations roadmap (src/agent/data/opencli-ops-index.json) from the adapters of OpenCLI (github.com/jackwener/OpenCLI, Apache-2.0):
//   node scripts/build-opencli-ops-index.mjs <OpenCLI checkout>
// Each adapter file (clis/<site>/<command>.js) declares a site command: what it does, whether it reads or writes, how it reaches the data (a public API, the person's own signed-in
// session, or the page itself) and which address it calls. Only that discovery data is kept, in the same shape as the first roadmap (siteops-index.json), so the agent learns, for the
// site it is on, which reads exist and which internal or public address serves them, and can confirm it in the page's own network traffic. Guidance only: it grants nothing, a write is
// never made from it, and every line is unverified third-party text. No OpenCLI code is copied or run.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2];
if (!root) { console.error('usage: node scripts/build-opencli-ops-index.mjs <OpenCLI checkout>'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const sha = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const str = (src, key) => {
  const m = new RegExp(`\\b${key}\\s*:\\s*(['"\`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1`).exec(src);
  return m ? m[2] : '';
};
const apps = {};
let files = 0;
let withAddress = 0;
for (const site of readdirSync(join(root, 'clis')).sort()) {
  const dir = join(root, 'clis', site);
  if (site.startsWith('_') || !statSync(dir).isDirectory()) continue;
  for (const f of readdirSync(dir).sort()) {
    if (!/\.js$/.test(f) || /\.test\.js$/.test(f)) continue;
    const src = readFileSync(join(dir, f), 'utf8');
    if (!/\bcli\s*\(/.test(src)) continue;
    const name = str(src, 'name') || f.replace(/\.js$/, '');
    const description = clean(str(src, 'description')).slice(0, 160);
    const access = /\baccess\s*:\s*['"]write['"]/.test(src) ? 'write' : 'read';
    const strategy = (/Strategy\.([A-Z]+)/.exec(src)?.[1] ?? str(src, 'strategy') ?? '').toLowerCase();
    const domain = str(src, 'domain').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const args = [...src.matchAll(/\{\s*name:\s*['"]([A-Za-z0-9_-]+)['"]([^}]*)\}/g)].slice(0, 8).map(m => (/required:\s*true/.test(m[2]) ? m[1] : `${m[1]}?`));
    // the first address the adapter calls: prefer an API-looking one
    const urls = [...src.matchAll(/https?:\/\/[A-Za-z0-9.-]+\.[a-z]{2,}(?:\/[^\s'"`)<>\\]*)?/g)].map(m => m[0].replace(/\$\{[^}]*\}/g, '{x}').replace(/[.,;]+$/, ''));
    const usable = urls.filter(u => !/schema\.org|w3\.org|example\.com|github\.com\/jackwener|localhost/.test(u));
    const url = usable.find(u => /\/api\/|api\.|\/v\d|\.json|graphql|\/ajax|\/x\//.test(u)) ?? '';
    const hint = clean(`${strategy}${url ? ` ${url}` : ''}`).slice(0, 150);
    if (url) withAddress++;
    files++;
    const app = apps[site] ??= { h: [], b: [], o: [] };
    const hosts = new Set(app.h);
    if (domain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) hosts.add(domain);
    else if (url) { try { hosts.add(new URL(url.replace(/\{x\}/g, 'x')).hostname); } catch { /* none */ } }
    app.h = [...hosts];
    app.o.push([name, description, access, args.join(', '), hint]);
  }
}
for (const [site, app] of Object.entries(apps)) if (!app.h.length || !app.o.length) delete apps[site];
const out = { repo: 'jackwener/OpenCLI', sha, licence: 'Apache-2.0', count: Object.keys(apps).length, apps };
writeFileSync(resolve(here, '../src/agent/data/opencli-ops-index.json'), JSON.stringify(out));
console.log(`${out.count} sites, ${files} commands, ${withAddress} with an address`);
