/**
 * Writes frontend/public/connect/repo-skills.json from the clones of the catalogued repositories: every skill file a
 * project ships (name, what it is for, path) and what each project says it can do. The computer agent searches it with
 * repos.mjs and reads the files themselves from the project at the catalogue's commit.
 *
 * Words are copied only from permissively licensed projects. For the rest only names and headings are kept.
 *
 *   node scripts/xroga/write-repo-skills.mjs <folders that hold the clones...>   (as <name> or <owner>__<name>)
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PERMISSIVE = /^(MIT|Apache|BSD|Zlib|ISC|MPL|Unlicense|CC0|BSL|Boost|PSF|0BSD)/i;
const HEADING = /feature|capabilit|what (it|you|can)|can do|highlight|support|tool|command|include|overview|key /i;

const plain = (text) => text.replace(/!\[[^\]]*\]\([^)]*\)|<[^>]*>/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (text, most) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '')}…`);

/** name and description of a skill file: its front matter when it has one, else its heading and first paragraph. */
export function skillOf(path, text) {
  const front = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const field = (key) => {
    const found = new RegExp(`^${key}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, 'm').exec(front)?.[1] ?? '';
    return plain(found.replace(/^[>|][+-]?/, '').replace(/^\s*["']|["']\s*$/g, ''));
  };
  const body = front ? text.slice(text.indexOf('---', 4) + 3) : text;
  const name = field('name') || path.split('/').at(-2) || plain(/^#\s+(.+)$/m.exec(body)?.[1] ?? 'skill');
  const what = field('description') || plain(body.split(/\r?\n\s*\r?\n/).find((part) => part.trim() && !/^\s*#/.test(part)) ?? '');
  return { name, what: cut(what, 260), path };
}

/** The lines under a README's feature headings; when it has none, its section headings. */
export function canOf(readme, permissive) {
  const lines = readme.split(/\r?\n/), out = [], headings = [];
  let inside = false, fenced = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const head = /^#{1,4}\s+(.+)$/.exec(line);
    if (head) { const title = plain(head[1]); inside = HEADING.test(title); if (title) headings.push(cut(title, 90)); continue; }
    const bullet = inside && permissive && /^\s{0,3}(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (bullet) { const said = plain(bullet[1]); if (said.length > 15) out.push(cut(said, 180)); }
  }
  return (out.length >= 3 ? out : [...out, ...headings]).slice(0, 30);
}

async function main(folders) {
  const catalog = JSON.parse(readFileSync(fileURLToPath(new URL('../../frontend/public/connect/repo-catalog.json', import.meta.url)), 'utf8'));
  const out = [], failed = [];
  for (const entry of catalog) {
    const places = folders.flatMap((folder) => [entry.repo ? join(folder, entry.repo.replace('/', '__')) : '', join(folder, entry.name)]).filter(Boolean);
    const dir = places.find((place) => existsSync(join(place, '.git'))) ?? places.at(-1);
    const git = async (...args) => (await run('git', ['-C', dir, ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 120000 })).stdout;
    try {
      const paths = (await git('ls-tree', '-r', '--name-only', entry.commit)).split('\n');
      const permissive = PERMISSIVE.test(entry.licence);
      const readme = paths.find((path) => /^README(\.md|\.rst|\.adoc|\.txt)?$/i.test(path));
      const can = readme ? canOf(await git('show', `${entry.commit}:${readme}`), permissive) : [];
      const files = paths.filter((path) => /(^|\/)SKILL\.md$/i.test(path));
      const skills = [];
      for (let at = 0; at < files.length; at += 8) {
        skills.push(...await Promise.all(files.slice(at, at + 8).map(async (path) => {
          const skill = skillOf(path, await git('show', `${entry.commit}:${path}`));
          return permissive ? skill : { name: skill.name, what: '', path };
        })));
      }
      out.push({ name: entry.name, readme: readme ?? '', can, skills });
    } catch (error) { failed.push(`${entry.name}: ${String(error.message).split('\n')[0].slice(0, 120)}`); }
  }
  writeFileSync(fileURLToPath(new URL('../../frontend/public/connect/repo-skills.json', import.meta.url)), `${JSON.stringify(out)}\n`);
  console.log(`${out.length} projects, ${out.reduce((n, e) => n + e.skills.length, 0)} skills, ${out.filter((e) => !e.can.length && !e.skills.length).map((e) => e.name).join(' ') || 'none empty'}`);
  if (failed.length) console.log(`FAILED ${failed.join(' | ')}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main((process.argv.length > 2 ? process.argv.slice(2) : ['']).map((folder) => resolve(folder)));
