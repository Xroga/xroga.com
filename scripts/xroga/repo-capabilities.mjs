/**
 * Writes backend/src/ai/repoCapabilities.data.ts: what Xroga knows about each of the owner's 300 repositories.
 * Manifests and READMEs in the study copies are read as data; nothing in them is run. An install name is listed only when
 * the public registry's own record for it points back to that repository, so a look-alike package is never suggested.
 *
 *   node scripts/xroga/repo-capabilities.mjs <repos-300-final.json> <clones folder> [older clones folder]
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [listFile, ...folders] = process.argv.slice(2);
if (!listFile || !folders.length) throw new Error('give the list file and the clones folder');
const OUT = 'backend/src/ai/repoCapabilities.data.ts';
const CLIENT = { 'user-agent': 'XrogaBuilder/1.0 (https://xroga.com)', accept: 'application/json' };

const read = (path) => { try { return statSync(path).size < 600_000 ? readFileSync(path, 'utf8') : ''; } catch { return ''; } };
const dirs = (path) => { try { return readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
const raw = JSON.parse(readFileSync(listFile, 'utf8').replace(/^﻿/, ''));
const list = Array.isArray(raw) ? raw : raw.repos;

function cloneOf(name) {
  const wanted = [name.replace('/', '__'), name.replace('/', '_'), name.split('/')[1]].map((s) => s.toLowerCase());
  for (const folder of folders) {
    const found = dirs(folder).find((d) => wanted.includes(d.toLowerCase()));
    if (found && existsSync(join(folder, found, '.git'))) return join(folder, found);
  }
  return null;
}

/** The manifests at the top and one or two folders down, nearest first. */
function manifests(root, file) {
  const at = [root, ...['packages', 'crates', 'sdk', 'python', 'js', 'libs', 'src'].flatMap((d) => [join(root, d), ...dirs(join(root, d)).slice(0, 60).map((s) => join(root, d, s))])];
  return at.map((d) => join(d, file)).filter(existsSync).map(read).filter(Boolean);
}

const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
const section = (text, head) => text.split(/^\[/m).find((part) => part.startsWith(head + ']')) ?? '';
const field = (text, key) => new RegExp(`^${key}\\s*=\\s*["']([^"'\\n]+)["']`, 'm').exec(text)?.[1];

function named(root, short) {
  const close = (a) => { const n = a.toLowerCase().replace(/^@[^/]+\//, '').replace(/[^a-z0-9]/g, ''), s = short.toLowerCase().replace(/[^a-z0-9]/g, ''); return n === s ? 0 : n.includes(s) || s.includes(n) ? 1 : 2; };
  const npm = manifests(root, 'package.json').map(json).filter((p) => p?.name && !p.private).sort((a, b) => close(a.name) - close(b.name)).slice(0, 4).map((p) => ({ registry: 'npm', name: p.name, bin: Boolean(p.bin) }));
  const py = manifests(root, 'pyproject.toml').map((t) => ({ name: field(section(t, 'project'), 'name') ?? field(section(t, 'tool.poetry'), 'name'), bin: /^\[(?:project\.scripts|tool\.poetry\.scripts)\]/m.test(t) }))
    .concat(manifests(root, 'setup.py').map((t) => ({ name: /\bname\s*=\s*["']([A-Za-z0-9_.-]+)["']/.exec(t)?.[1], bin: /console_scripts/.test(t) })))
    .filter((p) => p.name).sort((a, b) => close(a.name) - close(b.name)).slice(0, 4).map((p) => ({ registry: 'pypi', ...p }));
  const rust = manifests(root, 'Cargo.toml').map((t) => field(section(t, 'package'), 'name')).filter(Boolean).sort((a, b) => close(a) - close(b)).slice(0, 3).map((name) => ({ registry: 'crates', name }));
  const go = manifests(root, 'go.mod').map((t) => /^module\s+(\S+)/m.exec(t)?.[1]).filter(Boolean).slice(0, 1).map((name) => ({ registry: 'go', name }));
  // The repository's own name, for projects published from a folder this did not look in.
  const guess = [{ registry: 'npm', name: short.toLowerCase() }, { registry: 'pypi', name: short.toLowerCase() }];
  return [...npm, ...py, ...rust, ...go, ...guess].filter((p, i, all) => all.findIndex((q) => q.registry === p.registry && q.name === p.name) === i)
    .sort((a, b) => close(a.name) - close(b.name));
}

async function get(url) {
  for (let turn = 0; turn < 3; turn++) {
    const answer = await fetch(url, { headers: CLIENT, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (answer?.ok) return answer.json().catch(() => null);
    if (answer && answer.status !== 429 && answer.status < 500) return null;
    await new Promise((done) => setTimeout(done, 1500 * (turn + 1)));
  }
  return null;
}

async function proven(pack, repo) {
  const points = (value) => new RegExp(`github\\.com[/:]${repo.replace(/[.]/g, '\\.')}(?![\\w-])`, 'i').test(JSON.stringify(value ?? ''));
  if (pack.registry === 'go') return pack.name.toLowerCase().startsWith(`github.com/${repo.toLowerCase()}`) ? `go get ${pack.name}` : null;
  if (pack.registry === 'npm') {
    const data = await get(`https://registry.npmjs.org/${pack.name.replace('/', '%2F')}`);
    return data && points([data.repository, data.homepage, data.bugs]) ? `npm i ${pack.name}` : null;
  }
  if (pack.registry === 'pypi') {
    const data = await get(`https://pypi.org/pypi/${encodeURIComponent(pack.name)}/json`);
    return data && points([data.info?.project_urls, data.info?.home_page]) ? `pip install ${pack.name}` : null;
  }
  const data = await get(`https://crates.io/api/v1/crates/${encodeURIComponent(pack.name)}`);
  return data && points([data.crate?.repository, data.crate?.homepage]) ? `cargo add ${pack.name}` : null;
}

/** The README's own first lines that load the package: code only, no prose and no comments, so nothing there can give orders. */
function usage(root, names) {
  const readme = read(join(root, 'README.md')) || read(join(root, 'readme.md'));
  const mods = names.flatMap((n) => [n, n.replace(/-/g, '_'), n.replace(/^@[^/]+\//, '')]);
  for (const [, body] of readme.matchAll(/```(?:python|py|typescript|ts|javascript|js|tsx|jsx|rust|rs|go)\b[^\n]*\n([\s\S]*?)```/g)) {
    if (!mods.some((m) => new RegExp(`(?:import|from|require\\(|use)\\s*[{\\w, ]*["'\\s(]*${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(body))) continue;
    const lines = body.split('\n').map((l) => l.replace(/\s+(?:#|\/\/).*$/, '').trimEnd()).filter((l) => l.trim() && !/^\s*(?:#|\/\/|\/\*|\*|"""|\$|>)/.test(l) && l.length < 130);
    if (lines.length) return lines.slice(0, 7).join('\n');
  }
  return '';
}

const COPYLEFT = /\b(?:A?GPL)/i;
const clean = (text, most) => String(text ?? '').replace(/[\u0000-\u001f`<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most);

const out = [];
let at = 0;
async function worker() {
  while (at < list.length) {
    const i = at++, repo = list[i], [, short] = repo.name.split('/'), root = cloneOf(repo.name);
    const entry = { name: repo.name, area: repo.cat, about: clean(repo.desc, 220), licence: clean(repo.lic, 90), lang: clean(repo.lang, 20) };
    if (root) {
      entry.studied = true;
      const found = named(root, short);
      for (const pack of found.slice(0, 7)) {
        const install = await proven(pack, repo.name);
        if (!install) continue;
        entry.install = install;
        if (pack.bin) entry.command = true;
        const code = usage(root, [pack.name]);
        // A copyleft project is used as a separate program the person installs; its code is not put into their files.
        if (code && !COPYLEFT.test(entry.licence)) entry.usage = code;
        break;
      }
    }
    out[i] = entry;
    if (i % 25 === 0) process.stdout.write(`${i} `);
  }
}
await Promise.all(Array.from({ length: 5 }, worker));

writeFileSync(OUT, `// Made by scripts/xroga/repo-capabilities.mjs from the owner's 300 repositories: do not edit it by hand.
export interface RepoCapability { name: string; area: string; about: string; licence: string; lang: string; studied?: boolean; install?: string; command?: boolean; usage?: string }

export const REPO_CAPABILITIES: readonly RepoCapability[] = ${JSON.stringify(out, null, 1)};
`);
console.log(`\n${out.length} written; studied ${out.filter((e) => e.studied).length}; with a proven install ${out.filter((e) => e.install).length}; with usage ${out.filter((e) => e.usage).length}`);
console.log('not studied:', out.filter((e) => !e.studied).map((e) => e.name).join(' '));
