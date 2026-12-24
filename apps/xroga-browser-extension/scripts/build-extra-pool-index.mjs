// Builds the discovery index of the extra skill pools (src/agent/data/extra-pool-index.json): complete skill folders of six repositories whose skills the AAS pool does not carry:
//   coreyhaines31/marketingskills (MIT), amzn/selling-partner-agentic-toolkit (Apache-2.0), remotion-dev/skills (no licence file: only the discovery data is kept),
//   jackwener/opencli (Apache-2.0: how to author and repair a site adapter, recon order, hard stops), browser-act/skills (MIT: a skill-forging method and about 100 site extraction skills),
//   browserbase/skills (no licence file: only the discovery data is kept; trace-and-improve loop, safe browsing, verified evals).
// Only discovery data is kept; the text is read from the pinned commit when the agent asks for it, and it is third-party text that grants nothing.
//   node scripts/build-extra-pool-index.mjs <donors folder>   (reads the pinned commits from each checkout)
// A row: [id, repo, sha, dir (from the repository root), name, description, files]. A skill whose name the AAS pool already has is left out, so a skill is offered once.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const donors = process.argv[2];
if (!donors) { console.error('usage: node scripts/build-extra-pool-index.mjs <donors folder>'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const aas = JSON.parse(readFileSync(resolve(here, '../src/agent/data/aas-index.json'), 'utf8'));
const have = new Set(aas.rows.map(r => r[0]));
// `roots`: folders (from the repository root) whose sub-folders hold skills; `deep`: search them at any depth; `top`: also the skills directly at the repository root.
const SOURCES = [
  { dir: 'marketingskills', repo: 'coreyhaines31/marketingskills', licence: 'MIT', prefix: 'mkt-', roots: ['skills'] },
  { dir: 'selling-partner-agentic-toolkit', repo: 'amzn/selling-partner-agentic-toolkit', licence: 'Apache-2.0', prefix: 'amzn-', roots: ['skills'] },
  { dir: 'remotion-skills', repo: 'remotion-dev/skills', licence: 'none found (discovery data only)', prefix: 'rmt-', roots: ['skills'] },
  { dir: 'opencli', repo: 'jackwener/opencli', licence: 'Apache-2.0', prefix: 'opc-', roots: ['skills'] },
  { dir: 'browser-act-skills', repo: 'browser-act/skills', licence: 'MIT', prefix: 'bact-', roots: ['solutions'], deep: true, top: true },
  { dir: 'browserbase-skills', repo: 'browserbase/skills', licence: 'none found (discovery data only)', prefix: 'bbs-', roots: ['skills'] },
  // Google Ads (12-19, all three MIT, licence read from the repositories): operator skills for audits, triage, search terms, bidding, PMax, ad copy, tracking, reporting.
  { dir: 'ppc-ai-skills', repo: 'fourteenwm/ppc-ai-skills', licence: 'MIT', prefix: 'ppc-', roots: [], top: true },
  { dir: 'google-ads-skills-mardab96', repo: 'mardab96/google-ads-skills', licence: 'MIT', prefix: 'gam-', roots: [], top: true },
  { dir: 'claude-paid-media-skills', repo: 'gmmh1/claude-paid-media-skills', licence: 'MIT', prefix: 'pmk-', roots: ['skills'] },
  { dir: 'google-ads-skills-eliasmalmsandberg', repo: 'eliasmalmsandberg/google-ads-skills', licence: 'MIT', prefix: 'gae-', roots: ['skills'] },
];
// A source whose checkout is not in the donors folder keeps the rows it already has, so one repository can be added without every other checkout.
const previous = JSON.parse(readFileSync(resolve(here, '../src/agent/data/extra-pool-index.json'), 'utf8'));
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const TEXT = /\.(?:md|txt|json|ya?ml|csv|html?)$/i;
const CODE = /\.(?:py|js|mjs|sh)$/i;
const rows = [];
const skipped = [];
const seen = new Set();

function* skillFolders(root, rel, deep) {
  const here = join(root, rel);
  if (!existsSync(here)) return;
  for (const name of readdirSync(here).sort()) {
    const folder = join(here, name);
    if (name.startsWith('.') || name === 'node_modules' || !statSync(folder).isDirectory()) continue;
    const r = `${rel}/${name}`;
    if (existsSync(join(folder, 'SKILL.md'))) yield [r, name];
    else if (deep) yield* skillFolders(root, r, deep);
  }
}

for (const src of SOURCES) {
  const root = join(donors, src.dir);
  if (!existsSync(root)) { for (const r of previous.rows) if (r[1] === src.repo) { rows.push(r); seen.add(r[0]); } continue; }
  const sha = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
  const found = [];
  for (const r of src.roots) for (const f of skillFolders(root, r, src.deep)) found.push(f);
  if (src.top) for (const name of readdirSync(root).sort()) if (!name.startsWith('.') && existsSync(join(root, name, 'SKILL.md'))) found.push([name, name]);
  for (const [rel, name] of found) {
    const folder = join(root, rel);
    const id = src.prefix + name;
    if (have.has(name)) { skipped.push(`${src.repo}/${name}`); continue; }
    if (seen.has(id)) { skipped.push(`${src.repo}/${rel} (same name twice)`); continue; }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(name)) continue;
    seen.add(id);
    const text = readFileSync(join(folder, 'SKILL.md'), 'utf8');
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    const nm = clean(/^name:\s*(.+)$/m.exec(fm)?.[1]).replace(/^["']|["']$/g, '') || name;
    const d = /^description:\s*([\s\S]*?)(?=\r?\n[A-Za-z_-]+:|(?![\s\S]))/m.exec(fm)?.[1] ?? '';
    const description = clean(d.replace(/^>-?\s*/, '').replace(/^["']|["']$/g, '')).slice(0, 300);
    // text files beside SKILL.md (references, templates, examples; for the site skills also the extraction scripts), one level of folders, so the agent can read what the skill points to
    const wanted = f => TEXT.test(f) || (src.licence !== 'none found (discovery data only)' && CODE.test(f));
    const files = [];
    for (const sub of readdirSync(folder)) {
      const p = join(folder, sub);
      if (sub === 'SKILL.md' || sub.startsWith('.')) continue;
      if (statSync(p).isDirectory()) {
        if (/^(evals?|tests?|node_modules)$/.test(sub)) continue;
        for (const f of readdirSync(p)) if (wanted(f) && statSync(join(p, f)).isFile()) files.push(`${sub}/${f}`);
      } else if (wanted(sub)) files.push(sub);
    }
    rows.push([id, src.repo, sha, rel, nm, description, files.slice(0, 80)]);
  }
}
writeFileSync(resolve(here, '../src/agent/data/extra-pool-index.json'), JSON.stringify({ sources: SOURCES.map(s => ({ repo: s.repo, licence: s.licence })), count: rows.length, rows }));
console.log(`${rows.length} skills indexed; ${skipped.length} left out: ${skipped.join(', ').slice(0, 400)}`);
