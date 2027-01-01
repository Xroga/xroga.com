import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const connect = resolve(__dirname, '../../../public/connect');
const windows = process.platform === 'win32';
const KEY = 'k'.repeat(40);
const TASK_KEY = `xrt_${'t'.repeat(43)}`;
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const read = async (request: IncomingMessage) => { for await (const piece of request) void piece; };

/** The real connection of this system beside a stand-in website and model. `lease` is how long it waits for a silent page. */
async function connection(lease = 600) {
  const site = { asked: 0, bearers: [] as string[], hold: false };
  const server = createServer(async (request, response) => {
    if (request.url === '/connect/taskrunner.mjs') return void response.end(readFileSync(join(connect, 'taskrunner.mjs')));
    if (request.url !== '/api/computer/step') { response.statusCode = 404; return void response.end(); }
    await read(request);
    site.bearers.push(String(request.headers.authorization));
    if (site.hold) return;   // a model that is still thinking
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(site.asked++ === 0 ? { tool: 'list', args: { path: connect } } : { done: 'Looked at this computer.' }));
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const home = mkdtempSync(join(tmpdir(), 'xroga-host-'));
  const port = 47000 + Math.floor(Math.random() * 500);
  const call = async (path: string, body: unknown) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${KEY}`, origin } });
    return await response.json() as { ok: boolean; result: Record<string, string & boolean>; error?: string };
  };
  let helper: ChildProcess;
  const start = async () => {
    helper = spawn(windows ? 'powershell.exe' : 'python3', windows ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(connect, 'windows.ps1')] : [join(connect, 'unix.py')], {
      stdio: 'ignore', env: { ...process.env, ...(windows ? { LOCALAPPDATA: home } : { HOME: home }), XROGA_KEY: KEY, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_NODE: process.execPath, XROGA_TASK_LEASE: String(lease) },
    });
    for (let at = 0; at < 120; at += 1) { try { await call('/task', { op: 'alive', runId: 'run-nothing-1' }); return; } catch { await sleep(500); } }
    throw new Error('the connection did not start');
  };
  const tasks = join(home, windows ? 'Xroga' : '.xroga', 'tasks');
  const runId = 'run-12345678';
  const file = join(tasks, runId, 'job.json');
  /** What the page does before a task can go on by itself. */
  const handOver = async () => {
    assert.equal((await call('/task', { op: 'prepare' })).result.ready, true);
    assert.equal((await call('/task', { op: 'key', token: TASK_KEY })).ok, true);
    const job = { runId, request: 'look at this computer', turns: [], state: 'running', api: origin, origin, port, body: { request: 'look at this computer', parts: true } };
    assert.equal((await call('/task', { op: 'put', runId, job: JSON.stringify(job) })).ok, true);
  };
  const finished = async () => {
    for (let at = 0; at < 90; at += 1) { if (existsSync(file) && readFileSync(file, 'utf8').includes('"done"')) return; await sleep(500); }
    assert.fail(existsSync(file) ? readFileSync(file, 'utf8') : 'no task');
  };
  const end = async () => {
    await call('/disconnect', {}).catch(() => undefined);
    await sleep(1_500);
    helper.kill();
    server.closeAllConnections();
    server.close();
    rmSync(home, { recursive: true, force: true });
  };
  await start();
  return { site, call, runId, tasks, file, handOver, finished, end, start, kill: async () => { helper.kill(); await sleep(1_000); } };
}

test('the connection carries a task on with its own key once the page has gone', { timeout: 120_000 }, async () => {
  const it = await connection();
  try {
    assert.equal((await it.call('/task', { op: 'prepare' })).result.key, false);
    await it.handOver();
    assert.equal((await it.call('/task', { op: 'prepare' })).result.key, true);
    assert.ok(!readFileSync(join(it.tasks, 'key'), 'utf8').includes(TASK_KEY) || !windows, 'kept encrypted for this account on Windows');
    // A command run during the task could swap the runner for its own: it is then not started, so it never sees the key.
    writeFileSync(join(it.tasks, 'taskrunner.mjs'), '// something else');
    assert.equal((await it.call('/task', { op: 'start', runId: it.runId })).result.started, false);
    await it.call('/task', { op: 'prepare' });
    assert.equal((await it.call('/task', { op: 'start', runId: it.runId })).result.started, true);
    await it.finished();
    assert.deepEqual(it.site.bearers, [`Bearer ${TASK_KEY}`, `Bearer ${TASK_KEY}`]);
    const taken = JSON.parse((await it.call('/task', { op: 'take', runId: it.runId })).result.job);
    assert.match(taken.answer, /Looked at this computer\./);
    assert.ok(taken.turns.some((turn: { tool: string; result: string }) => turn.tool === 'list' && turn.result.includes('unix.py')), JSON.stringify(taken.turns));
    assert.deepEqual(readdirSync(it.tasks).sort(), ['key', 'taskrunner.mjs']);
    assert.equal((await it.call('/task', { op: 'put', runId: '..\\..\\x', job: '{}' })).ok, false);
    await it.call('/disconnect', {});
    assert.equal(existsSync(join(it.tasks, 'key')), false, 'disconnecting forgets the key');
  } finally { await it.end(); }
});

test('a page that dies without saying so is taken over, and its late actions are refused', { timeout: 120_000 }, async () => {
  const it = await connection(3);
  try {
    it.site.hold = true;
    await it.handOver();
    for (let at = 0; at < 5; at += 1) { await sleep(1_000); assert.equal((await it.call('/task', { op: 'alive', runId: it.runId })).result.taken, false); }
    assert.equal(it.site.asked + it.site.bearers.length, 0, 'nothing is taken over while the page says it is there');
    for (let at = 0; at < 60 && !it.site.bearers.length; at += 1) await sleep(500);
    assert.equal(it.site.bearers.length, 1, 'taken over after silence');
    const late = await it.call('/tool', { tool: 'list', args: { path: connect }, task: it.runId });
    assert.equal(late.ok, false);
    assert.match(late.error!, /carried on by this computer/);
    assert.equal((await it.call('/task', { op: 'alive', runId: it.runId })).result.taken, true);
  } finally { await it.end(); }
});

test('after the connection itself restarts, the task is picked up again', { timeout: 150_000 }, async () => {
  const it = await connection(3);
  try {
    await it.handOver();
    await it.kill();
    await it.start();
    await it.finished();
  } finally { await it.end(); }
});
