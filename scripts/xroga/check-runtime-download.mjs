// A computer with no Node: the real Windows connection fetches the runtime itself, then carries a task on with it.
// Downloads about 86 MB from nodejs.org into a temporary folder and removes it afterwards.
//   node scripts/xroga/check-runtime-download.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

assert.equal(process.platform, 'win32', 'this check is for the Windows connection');
const connect = resolve('frontend/public/connect');
const KEY = 'k'.repeat(40), TASK_KEY = `xrt_${'t'.repeat(43)}`;
const sleep = ms => new Promise(done => setTimeout(done, ms));
let asked = 0;
const site = createServer(async (request, response) => {
  if (request.url === '/connect/taskrunner.mjs') return void response.end(readFileSync(join(connect, 'taskrunner.mjs')));
  if (request.url !== '/api/computer/step') { response.statusCode = 404; return void response.end(); }
  for await (const piece of request) void piece;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(asked++ === 0 ? { tool: 'list', args: { path: connect } } : { done: 'Ran on the downloaded runtime.' }));
});
await new Promise(done => site.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${site.address().port}`;
const home = mkdtempSync(join(tmpdir(), 'xroga-runtime-'));
const port = 47900 + Math.floor(Math.random() * 90);
// No Node anywhere the connection can see, as on a computer that never had it.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(path|xroga_node)$/i.test(name)));
env.Path = (process.env.Path ?? process.env.PATH).split(delimiter).filter(folder => folder && !existsSync(join(folder, 'node.exe'))).join(delimiter);
const helper = spawn(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(connect, 'windows.ps1')],
  { stdio: 'ignore', env: { ...env, LOCALAPPDATA: home, XROGA_KEY: KEY, XROGA_PORT: String(port), XROGA_ORIGIN: origin } });
const call = async (path, body) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${KEY}`, origin } })).json();
const runtime = join(home, 'Xroga', 'node-22.21.1', 'node.exe');
try {
  let first;
  for (let at = 0; at < 120 && !first; at += 1) first = await call('/task', { op: 'prepare' }).catch(() => sleep(500).then(() => undefined));
  assert.equal(first.result.ready, false, 'there is no runtime yet');
  const began = Date.now();
  let ready = false;
  for (let at = 0; at < 300 && !ready; at += 1) { await sleep(2000); ready = (await call('/task', { op: 'prepare' })).result.ready; }
  assert.equal(ready, true, 'the runtime did not arrive');
  const size = statSync(runtime).size;
  const hash = createHash('sha256').update(readFileSync(runtime)).digest('hex');
  assert.equal(hash, '471961cb355311c9a9dd8ba417eca8269ead32a2231653084112554cda52e8b3');
  console.log(`PASS: downloaded ${size} bytes in ${Math.round((Date.now() - began) / 1000)} s, fingerprint matches`);
  const runId = 'run-runtime-1';
  assert.equal((await call('/task', { op: 'key', token: TASK_KEY })).ok, true);
  await call('/task', { op: 'put', runId, job: JSON.stringify({ runId, request: 'look', turns: [], state: 'running', api: origin, origin, port, body: {} }) });
  assert.equal((await call('/task', { op: 'start', runId })).result.started, true);
  const file = join(home, 'Xroga', 'tasks', runId, 'job.json');
  for (let at = 0; at < 90 && !readFileSync(file, 'utf8').includes('"done"'); at += 1) await sleep(500);
  const job = JSON.parse((await call('/task', { op: 'take', runId })).result.job);
  assert.equal(job.state, 'done', JSON.stringify(job));
  assert.match(job.answer, /Ran on the downloaded runtime\./);
  console.log('PASS: the task ran on the downloaded runtime');
} finally {
  await call('/disconnect', {}).catch(() => undefined);
  await sleep(2000);
  helper.kill();
  site.closeAllConnections();
  site.close();
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  console.log(existsSync(home) ? `LEFT BEHIND: ${home}` : 'removed the download');
}
