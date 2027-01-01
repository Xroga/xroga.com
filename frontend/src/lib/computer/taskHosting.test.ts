import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const connect = resolve(__dirname, '../../../public/connect');
const read = async (request: IncomingMessage) => { let text = ''; for await (const piece of request) text += piece; return text ? JSON.parse(text) : {}; };
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const KEY = 'k'.repeat(40);

test('the real Windows connection carries a task on after the page has gone', { skip: process.platform !== 'win32', timeout: 120_000 }, async () => {
  let asked = 0;
  const site = createServer(async (request, response) => {
    if (request.url === '/connect/taskrunner.mjs') return void response.end(readFileSync(join(connect, 'taskrunner.mjs')));
    if (request.url !== '/api/computer/step') { response.statusCode = 404; return void response.end(); }
    await read(request);
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(asked++ === 0 ? { tool: 'list', args: { path: connect } } : { done: 'Looked at this computer.' }));
  });
  await new Promise<void>(done => site.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
  const home = mkdtempSync(join(tmpdir(), 'xroga-host-'));
  const port = 47000 + Math.floor(Math.random() * 500);
  const helper = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(connect, 'windows.ps1')], {
    stdio: 'ignore', env: { ...process.env, LOCALAPPDATA: home, XROGA_KEY: KEY, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_NODE: process.execPath },
  });
  const call = async (path: string, body: unknown) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body),
      headers: { authorization: `Bearer ${KEY}`, origin, 'content-type': 'application/json' } });
    return await response.json() as { ok: boolean; result: any; error?: string };
  };
  try {
    let ready: any;
    for (let at = 0; at < 120 && !ready; at += 1) ready = await call('/task', { op: 'prepare' }).catch(() => sleep(500).then(() => undefined));
    assert.equal(ready.result.ready, true, JSON.stringify(ready));
    const runId = 'run-12345678';
    const job = { runId, request: 'look at this computer', turns: [], state: 'running', api: origin, origin, port, body: { request: 'look at this computer', parts: true } };
    assert.equal((await call('/task', { op: 'put', runId, job: JSON.stringify(job) })).ok, true);
    // The page says nothing more after this, as when its tab is closed.
    assert.equal((await call('/task', { op: 'start', runId, token: 'SIGN-IN-TOKEN' })).result.started, true);
    const file = join(home, 'Xroga', 'tasks', runId, 'job.json');
    for (let at = 0; at < 80 && JSON.parse(readFileSync(file, 'utf8')).state === 'running'; at += 1) await sleep(500);
    assert.ok(!readFileSync(file, 'utf8').includes('SIGN-IN-TOKEN'));
    const taken = JSON.parse((await call('/task', { op: 'take', runId })).result.job);
    assert.equal(taken.state, 'done', JSON.stringify(taken));
    assert.match(taken.answer, /Looked at this computer\./);
    assert.ok(taken.turns.some((turn: { tool: string; result: string }) => turn.tool === 'list' && turn.result.includes('windows.ps1')), JSON.stringify(taken.turns));
    assert.deepEqual(readdirSync(join(home, 'Xroga', 'tasks')), ['taskrunner.mjs']);
    assert.equal((await call('/task', { op: 'put', runId: '..\\..\\x', job: '{}' })).ok, false);
  } finally {
    await call('/disconnect', {}).catch(() => undefined);
    await sleep(1500);
    helper.kill();
    site.close();
    rmSync(home, { recursive: true, force: true });
  }
});
