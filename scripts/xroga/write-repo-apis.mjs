/**
 * Reads the source of every catalogued project and writes what it can actually do: the tools it serves to an agent,
 * its commands, and its public classes and functions, each with the file it is in. One file per project in
 * frontend/public/connect/api/, plus index.json (how much each has) and names.json (for searching across projects).
 *
 * Names are facts. The one-line explanations are the authors' words and are kept only for permissive licences.
 *
 *   node scripts/xroga/write-repo-apis.mjs <folder that holds the checked-out clones>
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PERMISSIVE = /^(MIT|Apache|BSD|Zlib|ISC|MPL|Unlicense|CC0|BSL|Boost|PSF|0BSD)/i;
const SKIP = /^(\.git|node_modules|dist|build|out|target|vendor|third_?party|external|extern|deps|tests?|__tests__|spec|benchmarks?|fixtures|docs?|examples?)$/i;
const SOURCE = /\.(py|js|mjs|ts|rs|gd|cs)$/;
const MOST = { tools: 600, commands: 400, api: 2500 };

const line = (text) => {
  const first = String(text ?? '').replace(/^[\s*/#!]+/gm, ' ').replace(/<[^>]*>|`/g, '').replace(/\{@\w+\s+([^}]*)\}/g, '$1').replace(/\s+/g, ' ').trim();
  const sentence = first.split(/(?<=[.!?])\s/)[0] ?? '';
  return sentence.startsWith('@') ? '' : sentence.slice(0, 160);
};

/** The comment that ends right before this point, as one line. */
function commentBefore(text, index) {
  const before = text.slice(Math.max(0, index - 1500), index).trimEnd();
  if (!before.endsWith('*/')) return '';
  const start = before.lastIndexOf('/**');
  return start < 0 ? '' : line(before.slice(start + 3, -2).split(/\n\s*\*?\s*@/)[0]);
}

export function toolsIn(path, text) {
  const found = [];
  const add = (name, what) => found.push([name, line(what), path]);
  if (/\.(js|mjs|ts)$/.test(path)) {
    for (const m of text.matchAll(/\.(?:tool|registerTool)\(\s*["'`]([\w.:-]{2,64})["'`]\s*,\s*(?:\{[^{}]{0,300}?description\s*:\s*)?(?:["'`]((?:\\.|[^"'`\\\n]){0,300}))?/g)) add(m[1], m[2]);
    for (const m of text.matchAll(/\bname\s*:\s*["'`]([\w.:-]{2,64})["'`]\s*,\s*description\s*:\s*(?:\r?\n\s*)?["'`]((?:\\.|[^"'`\\\n]){0,300})/g)) if (/inputSchema|parameters/.test(text.slice(m.index, m.index + 1200))) add(m[1], m[2]);
  }
  if (path.endsWith('.py')) {
    for (const m of text.matchAll(/^[ \t]*@[\w.]*\btool\b[^\n]*(?:\n[ \t]*@[^\n]*)*\n[ \t]*(?:async\s+)?def\s+(\w+)/gm)) add(m[1], /^[\s\S]{0,1500}?:[ \t]*\r?\n\s*[rf]?(?:"""|''')\s*([^\n"']*)/.exec(text.slice(m.index + m[0].length))?.[1]);
    for (const m of text.matchAll(/\bTool\(\s*name\s*=\s*["']([\w.:-]{2,64})["']\s*,\s*description\s*=\s*(?:\(\s*)?["']([^"'\n]{0,300})/g)) add(m[1], m[2]);
  }
  if (path.endsWith('.rs')) for (const m of text.matchAll(/#\[tool\((?:[^\]]{0,400}?description\s*=\s*"((?:\\.|[^"\\]){0,300}))?[^\]]{0,200}\)\]\s*(?:#\[[^\]]*\]\s*)*(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/g)) add(m[2], m[1]);
  return found;
}

export function commandsIn(path, text) {
  const found = [];
  const add = (name, what) => found.push([name, line(what), path]);
  if (path.endsWith('.py')) {
    for (const m of text.matchAll(/add_parser\(\s*["']([\w-]+)["'](?:[^)]{0,200}?help\s*=\s*["']([^"'\n]{0,200}))?/g)) add(m[1], m[2]);
    for (const m of text.matchAll(/^@[\w.]+\.command\((?:\s*(?:name\s*=\s*)?["']([\w-]+)["'])?[^\n]*(?:\n@[^\n]*|\n[ \t]+[^\n]*|\n\)[^\n]*)*?\n(?:async\s+)?def\s+(\w+)/gm)) add(m[1] ?? m[2].replace(/_/g, '-'), /^[^\n]*(?:\n[^\n]*){0,12}?:[ \t]*\r?\n\s*(?:"""|''')\s*([^\n"']*)/.exec(text.slice(m.index + m[0].length))?.[1]);
  }
  if (/\.(js|mjs|ts)$/.test(path)) for (const m of text.matchAll(/\.command\(\s*["'`]([\w:-]+(?:\s+[<[][^"'`\n]*)?)["'`](?:\s*,\s*["'`]([^"'`\n]{0,200}))?[\s\S]{0,160}?(?:\.description\(\s*["'`]([^"'`\n]{0,200})|(?=\n))/g)) add(m[1], m[3] ?? m[2]);
  return found;
}

export function apiIn(path, text) {
  const found = [];
  const add = (name, what) => { if (!name.startsWith('_') && name.length > 2) found.push([name, what, path]); };
  if (/\.(js|mjs|ts)$/.test(path) && !path.endsWith('.d.ts')) {
    for (const m of text.matchAll(/^(export\s+(?:default\s+)?)?(?:abstract\s+)?(?:async\s+)?(class|function|const|interface)\s+([A-Za-z_$][\w$]*)/gm)) {
      const note = commentBefore(text, m.index);
      // A top-level name counts when it is exported, or is a documented class (three.js exports at the end of the file).
      if (m[1] || (m[2] === 'class' && note)) add(m[3], note);
    }
  }
  if (path.endsWith('.py') && !/(^|\/)_(?!_init)/.test(path)) {
    for (const m of text.matchAll(/^(?:async\s+)?(?:class|def)\s+([A-Za-z]\w*)/gm)) add(m[1], line(/^[^\n]*(?:\n[^\n]*){0,10}?:[ \t]*(?:#[^\n]*)?\r?\n[ \t]+[rf]?(?:"""|''')\s*([^\n"']*)/.exec(text.slice(m.index, m.index + 1200))?.[1]));
  }
  if (path.endsWith('.rs')) for (const m of text.matchAll(/((?:^[ \t]*\/\/\/[^\n]*\n)*)(?:^[ \t]*#\[[^\n]*\n)*^[ \t]*pub\s+(?:async\s+)?(?:fn|struct|enum|trait)\s+(\w+)/gm)) add(m[2], line(m[1]));
  if (path.endsWith('.cs')) for (const m of text.matchAll(/((?:^[ \t]*\/\/\/[^\n]*\n)*)(?:^[ \t]*\[[^\n]*\n)*^[ \t]*public\s+(?:(?:static|sealed|abstract|partial|readonly)\s+)*(?:class|struct|interface|enum)\s+(\w+)/gm)) add(m[2], line(m[1].replace(/\/\/\//g, '')));
  if (path.endsWith('.gd')) for (const m of text.matchAll(/^class_name\s+(\w+)/gm)) add(m[1], line(/^##[^\n]*/m.exec(text)?.[0]));
  return found;
}

function* files(root, at = '') {
  for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
    const path = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { if (!SKIP.test(entry.name)) yield* files(root, path); }
    else if (entry.isFile() && SOURCE.test(entry.name) && !/\.(min|test|spec)\.|^test_/.test(entry.name)) yield path;
  }
}

/** One of each name; an entry that explains itself wins over one that does not. */
const unique = (list, most) => [...list.reduce((map, one) => (map.get(one[0])?.[1] ? map : map.set(one[0], one)), new Map()).values()]
  .sort((a, b) => Number(!!b[1]) - Number(!!a[1])).slice(0, most).sort((a, b) => a[2].localeCompare(b[2]) || a[0].localeCompare(b[0]));

export function read(root) {
  const all = { tools: [], commands: [], api: [] };
  for (const path of files(root)) {
    const full = join(root, path);
    if (statSync(full).size > 600000) continue;
    const text = readFileSync(full, 'utf8');
    all.tools.push(...toolsIn(path, text));
    all.commands.push(...commandsIn(path, text));
    all.api.push(...apiIn(path, text));
  }
  return { tools: unique(all.tools, MOST.tools), commands: unique(all.commands, MOST.commands), api: unique(all.api, MOST.api) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const clones = resolve(process.argv[2] ?? '.');
  const out = fileURLToPath(new URL('../../frontend/public/connect/api/', import.meta.url));
  mkdirSync(out, { recursive: true });
  const catalogue = JSON.parse(readFileSync(new URL('../../frontend/public/connect/repo-catalog.json', import.meta.url), 'utf8'));
  const index = {}, names = {}, empty = [];
  for (const entry of catalogue) {
    let found;
    try { found = read(join(clones, entry.name)); } catch { empty.push(entry.name); continue; }
    if (!found.tools.length && !found.commands.length && !found.api.length) { empty.push(entry.name); continue; }
    if (!PERMISSIVE.test(entry.licence)) for (const list of Object.values(found)) for (const one of list) one[1] = '';
    writeFileSync(join(out, `${entry.name}.json`), `${JSON.stringify({ name: entry.name, repo: entry.repo, licence: entry.licence, ...found })}\n`);
    index[entry.name] = [found.tools.length, found.commands.length, found.api.length];
    names[entry.name] = [...found.tools, ...found.commands, ...found.api.slice(0, 600)].map((one) => one[0]).join(' ');
  }
  writeFileSync(join(out, 'index.json'), `${JSON.stringify(index)}\n`);
  writeFileSync(join(out, 'names.json'), `${JSON.stringify(names)}\n`);
  const total = (at) => Object.values(index).reduce((sum, counts) => sum + counts[at], 0);
  console.log(`${Object.keys(index).length} projects: ${total(0)} tools, ${total(1)} commands, ${total(2)} classes and functions. No source read: ${empty.join(' ')}`);
}
