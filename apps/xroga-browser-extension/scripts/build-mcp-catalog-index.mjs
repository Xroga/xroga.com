// Builds the MCP server catalog (src/agent/data/mcp-catalog-index.json) from github.com/mcpHQ/awesome-mcp-servers (MIT):
//   node scripts/build-mcp-catalog-index.mjs <awesome-mcp-servers checkout>
// Only servers the extension's own client can use are kept: a Streamable HTTP address over https, and no key or login needed (the client never passes a token through the model).
// A row: [name, provider, description, endpoint, category]. Discovery data only; the person adds a server with the mcp action (an approved step), and its answers are third-party text.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2];
if (!root) { console.error('usage: node scripts/build-mcp-catalog-index.mjs <checkout>'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const sha = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim();
const all = JSON.parse(readFileSync(join(root, 'data', 'servers.json'), 'utf8'));
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const rows = [];
for (const s of all) {
  const ep = s.endpoints?.streamableHttp;
  if (typeof ep !== 'string' || !/^https:\/\//.test(ep) || /[?#]/.test(ep) && /key|token|secret/i.test(ep)) continue;
  if (!Array.isArray(s.auth) || !s.auth.includes('none')) continue;
  if (s.pricing && /paid/i.test(JSON.stringify(s.pricing)) && !/free/i.test(JSON.stringify(s.pricing))) continue;
  rows.push([clean(s.name).slice(0, 80), clean(s.provider).slice(0, 60), clean(s.description).slice(0, 220), ep.slice(0, 200), clean(s.category).slice(0, 40)]);
}
writeFileSync(resolve(here, '../src/agent/data/mcp-catalog-index.json'), JSON.stringify({ repo: 'mcpHQ/awesome-mcp-servers', sha, licence: 'MIT', count: rows.length, rows }));
console.log(`${rows.length} servers`);
