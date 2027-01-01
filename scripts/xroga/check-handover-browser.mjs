// A real headless Chromium runs the shipped handover code, the real computer connection of this system runs beside it,
// and the tab is closed in the middle of a task. The site and the model are stand-ins on this computer; nothing is charged.
//   node scripts/xroga/check-handover-browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const connect = resolve('frontend/public/connect');
const windows = process.platform === 'win32';
const KEY = 'k'.repeat(40);
const sleep = ms => new Promise(done => setTimeout(done, ms));
const script = (await build({ entryPoints: ['frontend/src/lib/computer/handover.ts'], bundle: true, write: false, format: 'iife', globalName: 'xroga' })).outputFiles[0].text;

const steps = [];
let tabClosed = false;
const site = createServer(async (request, response) => {
  if (request.url === '/') return void response.end(`<!doctype html><script>${script}</script>`);
  if (request.url === '/connect/taskrunner.mjs') return void response.end(readFileSync(join(connect, 'taskrunner.mjs')));
  if (request.url !== '/api/computer/step') { response.statusCode = 404; return void response.end(); }
  for await (const piece of request) void piece;
  steps.push({ afterClose: tabClosed, auth: request.headers.authorization });
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(steps.length === 1 ? { tool: 'list', args: { path: connect } } : { done: 'Finished with the tab closed.' }));
});
await new Promise(done => site.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${site.address().port}`;
const home = mkdtempSync(join(tmpdir(), 'xroga-browser-'));
const port = 47500 + Math.floor(Math.random() * 400);
const helper = spawn(windows ? 'powershell.exe' : 'python3', windows ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(connect, 'windows.ps1')] : [join(connect, 'unix.py')], {
  stdio: 'ignore', env: { ...process.env, ...(windows ? { LOCALAPPDATA: home } : { HOME: home }), XROGA_KEY: KEY, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_NODE: process.execPath },
});
const call = async (path, body) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${KEY}`, origin } })).json();
let browser;
try {
  for (let at = 0; at < 120; at += 1) { try { await call('/task', { op: 'prepare' }); break; } catch { await sleep(500); } }
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin);
  const runId = 'run-browser-1';
  await page.evaluate(async ({ port, KEY, origin, runId }) => {
    const hand = xroga.handover({ url: `http://127.0.0.1:${port}`, key: () => KEY, runId, page: window, token: async () => 'SIGN-IN-TOKEN',
      job: { request: 'look', api: origin, origin, port } });
    await hand.keep([], { request: 'look', parts: true });
  }, { port, KEY, origin, runId });
  assert.equal(steps.length, 0, 'nothing runs while the page is open');
  tabClosed = true;
  await page.close({ runBeforeUnload: true });
  for (let at = 0; at < 60 && steps.length < 2; at += 1) await sleep(500);
  await sleep(1500);
  assert.deepEqual(steps.map(s => s.afterClose), [true, true]);
  assert.equal(steps[0].auth, 'Bearer SIGN-IN-TOKEN');
  // The person comes back.
  const again = await context.newPage();
  await again.goto(origin);
  const back = await again.evaluate(({ port, KEY, runId }) => xroga.handover({ url: `http://127.0.0.1:${port}`, key: () => KEY, runId, page: window, token: async () => null,
    job: { request: 'look', api: '', origin: '', port } }).take(), { port, KEY, runId });
  assert.equal(back?.state, 'done', JSON.stringify(back));
  assert.match(back.answer, /Finished with the tab closed\./);
  assert.equal(back.turns[0].tool, 'list');
  console.log('PASS: the tab was closed, the computer finished the task, and the reopened page got it back');
} finally {
  await browser?.close();
  await call('/disconnect', {}).catch(() => undefined);
  await sleep(1500);
  helper.kill();
  site.close();
  rmSync(home, { recursive: true, force: true });
}
