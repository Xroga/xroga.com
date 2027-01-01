#!/usr/bin/env node
// Refuses any Cloud Run change that would bill while idle: instance-based CPU,
// minimum instances above zero (service, revision or tagged revision), manual scaling.
//   node no-always-on.mjs live              check what is deployed now
//   node no-always-on.mjs manifest <file>   check a service definition before applying it
//   node no-always-on.mjs repo              check every deploy file in the repository (CI)
//   node no-always-on.mjs hook              Claude Code PreToolUse hook (command on stdin)
import { readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CPU = 'cpu is billed while idle (instance-based billing)';
const MIN = 'minimum instances above zero';
const MANUAL = 'manual scaling keeps instances running';

export function checkManifestText(text) {
  const out = [];
  if (/cpu-throttling["']?\s*[:=]\s*["']?false/i.test(text) || /cpuIdle["']?\s*:\s*false/.test(text)) out.push(CPU);
  if (/(?:\/minScale|minInstanceCount)["']?\s*[:=]\s*["']?[1-9]/.test(text)) out.push(MIN);
  if (/scalingMode["']?\s*[:=]\s*["']?manual/i.test(text)) out.push(MANUAL);
  return out;
}

const checkAnnotations = (annotations, where) => checkManifestText(JSON.stringify(annotations ?? {})).map(v => `${where}: ${v}`);

export function checkCommand(command, { read = p => readFileSync(p, 'utf8'), describe } = {}) {
  const out = [];
  for (const part of String(command).replace(/\\\r?\n|`\r?\n/g, ' ').split(/&&|\|\||[;|\n]/)) {
    const m = /\bgcloud(?:\.cmd)?["']?\s+(?:(?:alpha|beta)\s+)?run\s+(.*)/s.exec(part);
    if (!m) continue;
    const rest = m[1];
    if (/--no-cpu-throttling\b/.test(rest)) out.push(CPU);
    if (/--(?:service-)?min(?:-instances)?(?:=|\s+)["']?(?!0\b)\w/.test(rest)) out.push(MIN);
    if (/--scaling(?:=|\s+)["']?(?:[1-9]|manual)/.test(rest)) out.push(MANUAL);
    out.push(...checkManifestText(rest));
    const replace = /services\s+replace\s+(?:--\S+\s+)*["']?([^\s"']+)/.exec(rest);
    if (replace) {
      try { out.push(...checkManifestText(read(replace[1]))); }
      catch { out.push(`cannot read ${replace[1]} to check it; use its full path`); }
    }
    const moves = /--(?:to-revisions|to-tags|set-tags|update-tags)(?:=|\s+)["']?([^\s"']+)/.exec(rest);
    if (moves && describe) {
      for (const pair of moves[1].split(',')) {
        const [left, right] = pair.split('=');
        const name = /to-revisions/.test(moves[0]) ? left : right;
        if (!name || name === 'LATEST' || /--to-tags/.test(moves[0])) continue;
        try { out.push(...checkAnnotations(describe(name, rest).metadata?.annotations, name)); }
        catch { out.push(`cannot read revision ${name} to check it`); }
      }
    }
  }
  return [...new Set(out)];
}

export function checkLive(services, revisions) {
  if (!services.length) return ['no services were read, so nothing is proved'];
  const out = [];
  for (const s of services) {
    const name = s.metadata.name;
    out.push(...checkAnnotations(s.metadata.annotations, name));
    out.push(...checkAnnotations(s.spec?.template?.metadata?.annotations, `${name} template`));
    for (const t of s.status?.traffic ?? []) {
      if (!t.percent && !t.tag) continue;
      const r = revisions[t.revisionName];
      if (!r) out.push(`${name} revision ${t.revisionName}: not readable`);
      else out.push(...checkAnnotations(r.metadata.annotations, `${name} revision ${t.revisionName}`));
    }
  }
  return out;
}

const DEPLOY_FILE = /\.(?:ya?ml|json|sh|ps1|cmd|tf|mjs|py|toml)$|(?:^|\/)Dockerfile[^/]*$/i;
// Tests and this guard spell out the forbidden settings on purpose; docs deploy nothing.
const NOT_DEPLOYED = /(?:^|\/)(?:docs|tests?|node_modules)\/|\.test\.|(?:^|\/)no-always-on\.mjs$|^apps\/|^frontend\//;

export function checkFiles(files) {
  const out = [];
  for (const { path, text } of files) {
    if (!DEPLOY_FILE.test(path) || NOT_DEPLOYED.test(path)) continue;
    const found = new Set([...checkManifestText(text), ...checkCommand(text.replace(/^\s*(?:-\s*)?run:\s*/gm, ''))
      .filter(v => !v.startsWith('cannot read'))]);
    for (const v of found) out.push(`${path}: ${v}`);
  }
  return out;
}

const project = process.env.XROGA_GCP_PROJECT || 'project-c40d4821-e647-4fa2-92d';
const region = process.env.XROGA_GCP_REGION || 'us-east4';
function gcloud(args) {
  const full = ['run', ...args, '--project', project, '--format=json'];
  const out = process.platform === 'win32'
    ? execFileSync('cmd.exe', ['/d', '/c', 'gcloud.cmd', ...full], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    : execFileSync('gcloud', full, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return JSON.parse(out);
}
const describeRevision = name => {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad revision name');
  return gcloud(['revisions', 'describe', name, '--region', region]);
};

function main([mode, file]) {
  if (mode === 'hook') {
    const command = JSON.parse(readFileSync(0, 'utf8')).tool_input?.command ?? '';
    const found = checkCommand(command, { describe: describeRevision });
    if (!found.length) return 0;
    console.error(`Blocked: this would bring back always-on Cloud Run billing.\n- ${found.join('\n- ')}\nUse request-based billing: --cpu-throttling and --min-instances=0.`);
    return 2;
  }
  let found;
  if (mode === 'manifest' && file) found = checkManifestText(readFileSync(file, 'utf8'));
  else if (mode === 'repo') {
    const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
    found = checkFiles(paths.filter(p => DEPLOY_FILE.test(p) && !NOT_DEPLOYED.test(p)).map(path => ({ path, text: readFileSync(path, 'utf8') })));
  }
  else if (mode === 'live') {
    const services = gcloud(['services', 'list']);
    const revisions = Object.fromEntries(gcloud(['revisions', 'list', '--region', region]).map(r => [r.metadata.name, r]));
    found = checkLive(services, revisions);
  } else { console.error('usage: no-always-on.mjs live | manifest <file> | hook'); return 64; }
  console.log(found.length ? `FAIL\n- ${found.join('\n- ')}` : 'PASS: nothing is billed while idle');
  return found.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exit(main(process.argv.slice(2)));
}
