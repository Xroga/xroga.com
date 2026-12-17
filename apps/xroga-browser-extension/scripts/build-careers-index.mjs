// Builds the careers directory (src/agent/data/careers-index.json) from FSB's career site guides (github.com/fullselfbrowsing/FSB, MIT):
//   node scripts/build-careers-index.mjs <FSB checkout> <40-hex commit sha>
// For each company or job board: its name, the address of its careers or jobs page, the applicant-tracking system when the guide names one, and the hosts the guide matches. Only this
// directory data is kept: the guides' selectors and command scripts belong to FSB's own agent and go stale with every site redesign.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [root, sha] = process.argv.slice(2);
if (!root || !/^[a-f0-9]{40}$/.test(sha ?? '')) { console.error('usage: node scripts/build-careers-index.mjs <FSB checkout> <40-hex sha>'); process.exit(2); }
const dir = join(root, 'extension', 'site-guides', 'career');
const rows = [];
for (const f of readdirSync(dir).sort()) {
  if (f === '_shared.js' || f === 'generic.js' || !f.endsWith('.js')) continue;
  const t = readFileSync(join(dir, f), 'utf8');
  const g = re => (re.exec(t) || [])[1] || '';
  const site = g(/site:\s*'((?:[^'\\]|\\.)+)'/).replace(/\\'/g, "'");
  const url = g(/careerUrl:\s*'([^']+)'/);
  const ats = g(/ats:\s*'([^']+)'/);
  if (!site || !url) continue;
  try { if (new URL(url).protocol !== 'https:') continue; } catch { continue; }
  rows.push([site, url, ats]);
}
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(resolve(here, '../src/agent/data/careers-index.json'), JSON.stringify({ repo: 'fullselfbrowsing/FSB', sha, count: rows.length, rows }));
console.log(`${rows.length} careers pages`);
