// Builds the discovery index of the extra skill pools (src/agent/data/extra-pool-index.json): complete skill folders of three repositories whose skills the AAS pool does not carry:
//   coreyhaines31/marketingskills (MIT), amzn/selling-partner-agentic-toolkit (Apache-2.0), remotion-dev/skills (no licence file: only the discovery data is kept, the text is read from
//   the pinned commit when the agent asks for it, as for every pool skill).
//   node scripts/build-extra-pool-index.mjs <donors folder>   (reads the pinned commits from each checkout)
// A row: [id, repo, sha, dir, name, description, files]. Only discovery data is kept; a skill whose name the AAS pool already has is left out, so a skill is offered once.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const donors = process.argv[2];
if (!donors) { console.error('usage: node scripts/build-extra-pool-index.mjs <donors folder>'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const aas = JSON.parse(readFileSync(resolve(here, '../src/agent/data/aas-index.json'), 'utf8'));
const have = new Set(aas.rows.map(r => r[0]));
const SOURCES = [
  { dir: 'marketingskills', repo: 'coreyhaines31/marketingskills', licence: 'MIT', prefix: 'mkt-' },
  { dir: 'selling-partner-agentic-toolkit', repo: 'amzn/selling-partner-agentic-toolkit', licence: 'Apache-2.0', prefix: 'amzn-' },
  { dir: 'remotion-skills', repo: 'remotion-dev/skills', licence: 'none found (discovery data only)', prefix: 'rmt-' },
];
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const rows = [];
const skipped = [];
for (const src of SOURCES) {
  const root = join(donors, src.dir);
  const sha = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
  const skillsDir = join(root, 'skills');
  for (const name of readdirSync(skillsDir).sort()) {
    const folder = join(skillsDir, name);
    const file = join(folder, 'SKILL.md');
    if (!statSync(folder).isDirectory() || !existsSync(file)) continue;
    if (have.has(name)) { skipped.push(`${src.repo}/${name}`); continue; }
    const text = readFileSync(file, 'utf8');
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    const nm = clean(/^name:\s*(.+)$/m.exec(fm)?.[1]).replace(/^["']|["']$/g, '') || name;
    let description = '';
    const d = /^description:\s*([\s\S]*?)(?=\r?\n[A-Za-z_-]+:|(?![\s\S]))/m.exec(fm)?.[1] ?? '';
    description = clean(d.replace(/^>-?\s*/, '').replace(/^["']|["']$/g, '')).slice(0, 300);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(name)) continue;
    // text files beside SKILL.md (references, templates, examples), one level of folders, so the agent can read what the skill points to
    const files = [];
    for (const sub of readdirSync(folder)) {
      const p = join(folder, sub);
      if (sub === 'SKILL.md' || sub.startsWith('.')) continue;
      if (statSync(p).isDirectory()) {
        if (/^(evals?|tests?|node_modules)$/.test(sub)) continue;
        for (const f of readdirSync(p)) if (/\.(?:md|txt|json|ya?ml|csv|html?)$/i.test(f) && statSync(join(p, f)).isFile()) files.push(`${sub}/${f}`);
      } else if (/\.(?:md|txt|json|ya?ml|csv|html?)$/i.test(sub)) files.push(sub);
    }
    rows.push([src.prefix + name, src.repo, sha, name, nm, description, files.slice(0, 80)]);
  }
}
writeFileSync(resolve(here, '../src/agent/data/extra-pool-index.json'), JSON.stringify({ sources: SOURCES.map(s => ({ repo: s.repo, licence: s.licence })), count: rows.length, rows }));
console.log(`${rows.length} skills indexed; ${skipped.length} left out because the AAS pool has them: ${skipped.join(', ').slice(0, 300)}`);
