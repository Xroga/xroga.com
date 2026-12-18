#!/usr/bin/env node
// Speed of browser-agent model turns from the API's own [browser-turn] logs, for before/after comparisons. Read-only. Times are in milliseconds.
//   node scripts/xroga/browser-turn-report.mjs --project <gcp project> [--since 2026-12-12T16:30:00Z] [--until ...]
import { execFileSync } from 'node:child_process';

const arg = name => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const project = arg('project');
if (!project) { console.error('usage: browser-turn-report.mjs --project <gcp project> [--since ISO] [--until ISO]'); process.exit(2); }
const fields = ['[browser-turn]', 'timings', 'queue', 'provider_headers', 'reservation', 'settled', 'save', 'checks', 'count', 'ms:', 'elapsedMs', 'inputTokens', 'cachedTokens', 'outputTokens', 'effort'];
const filter = ['resource.type="cloud_run_revision"', 'resource.labels.service_name="xroga-api"', `(${fields.map(f => `textPayload:"${f}"`).join(' OR ')})`,
  ...(arg('since') ? [`timestamp>="${arg('since')}"`] : ['timestamp>="' + new Date(Date.now() - 3 * 864e5).toISOString() + '"']),
  ...(arg('until') ? [`timestamp<="${arg('until')}"`] : [])].join(' AND ');
const gcloud = process.platform === 'win32' ? 'gcloud.cmd' : 'gcloud';
const rows = JSON.parse(execFileSync(gcloud, ['logging', 'read', JSON.stringify(filter), `--project=${project}`, '--limit=20000', '--format=json'], { maxBuffer: 256 * 1024 * 1024, shell: process.platform === 'win32' }));
rows.sort((a, b) => a.timestamp.localeCompare(b.timestamp) || String(a.insertId).localeCompare(String(b.insertId)));

const turns = [];
let turn;
for (const row of rows) {
  const line = row.textPayload ?? '';
  if (line.startsWith('[browser-turn]')) turns.push((turn = {}));
  if (!turn) continue;
  for (const [, key, value] of line.matchAll(/(\w+): '?([\w.-]+)'?/g)) turn[key] ??= value;
}
const done = turns.filter(t => t.elapsedMs);
const q = (list, p) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))];
for (const effort of [...new Set(done.map(t => t.effort))]) {
  const set = done.filter(t => t.effort === effort);
  console.log(`effort ${effort}: ${set.length} turns, ${set.filter(t => Number(t.cachedTokens) > 0).length} with cached input`);
  for (const key of ['elapsedMs', 'queue', 'provider_headers', 'settled', 'save', 'ms', 'count', 'inputTokens', 'outputTokens']) {
    const list = set.filter(t => t[key] !== undefined).map(t => Number(t[key]));
    if (list.length) console.log(`  ${({ ms: 'checks_ms', count: 'checks' })[key] ?? key}: p50 ${q(list, 0.5)}  p95 ${q(list, 0.95)}  (n=${list.length})`);
  }
}
if (!done.length) console.log('no completed turns in that window');
