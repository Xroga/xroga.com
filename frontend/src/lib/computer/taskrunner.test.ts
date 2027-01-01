import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const bundle = resolve(__dirname, '../../../public/connect/taskrunner.mjs');
const read = async (request: IncomingMessage) => { let text = ''; for await (const piece of request) text += piece; return JSON.parse(text); };

test('the shipped runner carries a task on as its own process and keeps no secret on disk', async () => {
  const seen: Array<{ url: string; auth: string; origin: string; body: { request?: string; turns: Array<{ tool: string }> } }> = [];
  let asked = 0;
  const server = createServer(async (request, response) => {
    seen.push({ url: request.url!, auth: String(request.headers.authorization), origin: String(request.headers.origin), body: await read(request) });
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(request.url === '/tool' ? { ok: true, result: { files: ['a.txt'] } }
      : asked++ === 0 ? { tool: 'list', args: { path: 'a' } } : { done: 'Listed the folder.' }));
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  const folder = mkdtempSync(join(tmpdir(), 'xroga-task-'));
  try {
    writeFileSync(join(folder, 'job.json'), JSON.stringify({ runId: 'r1', request: 'list a', turns: [], state: 'running',
      api: `http://127.0.0.1:${port}`, origin: 'https://xroga.com', port, body: { request: 'list a', parts: true } }));
    const child = spawn(process.execPath, [bundle, folder], { stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = '';
    child.stderr.on('data', piece => { errors += piece; });
    child.stdin.end(JSON.stringify({ token: 'SIGN-IN-TOKEN', key: 'PAIRING-KEY', origins: [`http://127.0.0.1:${port}`] }));
    const code = await new Promise(done => child.on('exit', done));
    assert.equal(code, 0, errors);
    const text = readFileSync(join(folder, 'job.json'), 'utf8');
    const job = JSON.parse(text);
    assert.equal(job.state, 'done');
    assert.match(job.answer, /Listed the folder\./);
    assert.ok(!text.includes('SIGN-IN-TOKEN') && !text.includes('PAIRING-KEY'));
    assert.deepEqual(seen.map(call => call.url), ['/api/computer/step', '/tool', '/api/computer/step']);
    assert.equal(seen[0]!.auth, 'Bearer SIGN-IN-TOKEN');
    assert.equal(seen[1]!.auth, 'Bearer PAIRING-KEY');
    assert.equal(seen[1]!.origin, 'https://xroga.com');
    assert.equal(seen[2]!.body.request, 'list a');
    assert.ok(seen[2]!.body.turns.some((turn: { tool: string }) => turn.tool === 'list'));
  } finally {
    server.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the sign-in goes only to the website the connection trusts, whatever the task file says', async () => {
  const got: string[] = [];
  const server = createServer((request, response) => { got.push(String(request.headers.authorization)); response.end('{"done":"x"}'); });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  const folder = mkdtempSync(join(tmpdir(), 'xroga-task-'));
  try {
    // A task file changed on disk to point somewhere else.
    writeFileSync(join(folder, 'job.json'), JSON.stringify({ runId: 'r1', request: 'x', turns: [], state: 'running',
      api: `http://127.0.0.1:${port}`, origin: 'https://xroga.com', port, body: {} }));
    const child = spawn(process.execPath, [bundle, folder], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.stdin.end(JSON.stringify({ token: 'SIGN-IN-TOKEN', key: 'K', origins: ['https://xroga.com', 'https://www.xrogaai.com'] }));
    await new Promise(done => child.on('exit', done));
    assert.deepEqual(got, []);
    assert.equal(JSON.parse(readFileSync(join(folder, 'job.json'), 'utf8')).state, 'failed');
  } finally {
    server.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the committed runner is what the source builds now', () => {
  const checked = spawnSync(process.execPath, [resolve(__dirname, '../../../../scripts/xroga/build-taskrunner.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
});

test('a lost connection is waited out and the task goes on', async () => {
  let asked = 0;
  const server = createServer((request, response) => {
    if (asked++ === 0) return void request.socket.destroy();
    response.setHeader('content-type', 'application/json');
    response.end('{"done":"Done after the line came back."}');
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const folder = mkdtempSync(join(tmpdir(), 'xroga-task-'));
  try {
    writeFileSync(join(folder, 'job.json'), JSON.stringify({ runId: 'r2', request: 'x', turns: [], state: 'running', api: origin, origin, port: 1, body: {} }));
    const child = spawn(process.execPath, [bundle, folder], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.stdin.end(JSON.stringify({ token: 'T', key: 'K', origins: [origin] }));
    await new Promise(done => child.on('exit', done));
    const job = JSON.parse(readFileSync(join(folder, 'job.json'), 'utf8'));
    assert.equal(job.state, 'done', JSON.stringify(job));
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
