/**
 * Lists the skills of well-known public skill repositories (name, purpose, place, licence) in backend/src/data/skills.json.
 * The skills themselves are not copied: one is read from its repository when it is used. node scripts/xroga/skill-index.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
const REPOSITORIES = ['Graphify-Labs/graphify', 'anthropics/skills', 'openai/skills', 'vercel-labs/agent-skills', 'supabase/agent-skills', 'cloudflare/skills', 'huggingface/skills', 'google-gemini/gemini-skills', 'microsoft/skills', 'remotion-dev/skills', 'expo/skills', 'getsentry/skills', 'obra/superpowers', 'addyosmani/agent-skills', 'trailofbits/skills', 'wshobson/agents', 'K-Dense-AI/scientific-agent-skills'];
const get = async (url) => { for (let i = 0; i < 3; i++) { try { const response = await fetch(url, { headers: { 'User-Agent': 'skill-index' }, signal: AbortSignal.timeout(15_000) }); if (response.ok) return response; if (response.status === 404) return; } catch { /* again */ } } };
const flat = (text, most) => { const one = text.replace(/\s+/g, ' ').replace(/^['"]|['"]$/g, '').trim(); return one.length > most ? one.slice(0, most).replace(/\s\S*$/, '') + '…' : one; };
const skills = [], seen = new Set();
for (const repo of REPOSITORIES) {
  const [tree, about] = await Promise.all([get(`https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`), get(`https://api.github.com/repos/${repo}`)]);
  if (!tree) { console.log(repo, 'not read'); continue; }
  const paths = (await tree.json()).tree.map((one) => one.path).filter((path) => /(?:^|\/)SKILL\.md$/.test(path) && !/(?:^|\/)(?:evals?|tests?|legacy|fixtures?|templates?|examples?|deprecated|node_modules)\//i.test(path)), licence = about ? (await about.json()).license?.spdx_id ?? 'NONE' : 'NONE';
  let at = 0, kept = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (at < paths.length) {
      const path = paths[at++], response = await get(`https://raw.githubusercontent.com/${repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`), head = response && /^---\r?\n([\s\S]*?)\r?\n---/.exec(await response.text())?.[1];
      if (!head) continue;
      const name = /^name:\s*(.+)$/m.exec(head)?.[1]?.replace(/['"]/g, '').trim(), about = /^description:\s*(?:[>|][-+]?\s*\r?\n)?([\s\S]*?)(?=\r?\n[\w-]+:|$(?![\s\S]))/m.exec(head)?.[1], own = /^license:\s*(.+)$/m.exec(head)?.[1];
      if (!name || !about || seen.has(`${repo} ${name}`)) continue;
      seen.add(`${repo} ${name}`); kept++;
      skills.push([name, flat(about, 220), `${repo}/${path.replace(/\/?SKILL\.md$/, '')}`, flat(own && !/^complete/i.test(own) ? own : /proprietary/i.test(own ?? '') ? 'PROPRIETARY' : licence, 40)]);
    }
  }));
  console.log(repo, kept, licence);
}
skills.sort((a, b) => (a[2] < b[2] ? -1 : 1));
const to = new URL('../../backend/src/data/skills.json', import.meta.url); mkdirSync(new URL('.', to), { recursive: true });
writeFileSync(to, `{"skills":[\n${skills.map((one) => JSON.stringify(one)).join(',\n')}\n]}\n`);
console.log(skills.length);
