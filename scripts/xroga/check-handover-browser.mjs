// A real headless Chromium runs the shipped handover code, the real computer connection of this system runs beside it,
// and in the middle of a task the tab is closed, crashed, or the whole browser is killed. The site and the model are stand-ins on this computer; nothing is charged.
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
const TASK_KEY = `xrt_${'t'.repeat(43)}`;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const script = (await build({ entryPoints: ['frontend/src/lib/computer/handover.ts'], bundle: true, write: false, format: 'iife', globalName: 'xroga' })).outputFiles[0].text;

const steps = [];
let gone = false;
const site = createServer(async (request, response) => {
  if (request.url === '/') return void response.end(`<!doctype html><script>${script}</script>`);
  if (request.url === '/connect/taskrunner.mjs') return void response.end(readFileSync(join(connect, 'taskrunner.mjs')));
  if (request.url !== '/api/computer/step') { response.statusCode = 404; return void response.end(); }
  for await (const piece of request) void piece;
  steps.push({ gone, auth: request.headers.authorization });
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(steps.length === 1 ? { tool: 'list', args: { path: connect } } : { done: 'Finished while the page was gone.' }));
});
await new Promise(done => site.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${site.address().port}`;
const home = mkdtempSync(join(tmpdir(), 'xroga-browser-'));
const port = 47500 + Math.floor(Math.random() * 400);
const helper = spawn(windows ? 'powershell.exe' : 'python3', windows ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(connect, 'windows.ps1')] : [join(connect, 'unix.py')], {
  stdio: 'ignore', env: { ...process.env, ...(windows ? { LOCALAPPDATA: home } : { HOME: home }), XROGA_KEY: KEY, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_NODE: process.execPath, XROGA_TASK_LEASE: '6' },
});
const call = async (path, body) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${KEY}`, origin } })).json();
const start = runId => async ({ port, KEY, origin, runId, TASK_KEY }) => {
  window.hand = xroga.handover({ url: `http://127.0.0.1:${port}`, key: () => KEY, runId, page: window, taskKey: async () => TASK_KEY,
    job: { request: 'look', api: origin, origin, port } });
  return window.hand.keep([], { request: 'look', parts: true });
};
/** Comes back to the page and collects what the computer did. */
const collect = async (context, runId) => {
  const page = await context.newPage();
  await page.goto(origin);
  return page.evaluate(({ port, KEY, runId }) => xroga.handover({ url: `http://127.0.0.1:${port}`, key: () => KEY, runId, page: window, taskKey: async () => null,
    job: { request: 'look', api: '', origin: '', port } }).take(), { port, KEY, runId });
};
const until = async done => { for (let at = 0; at < 80 && !done(); at += 1) await sleep(500); await sleep(1500); };
let server, browser;
try {
  for (let at = 0; at < 120; at += 1) { try { await call('/task', { op: 'prepare' }); break; } catch { await sleep(500); } }
  for (const how of ['the tab is closed', 'the tab crashes', 'the whole browser is killed']) {
    server = await chromium.launchServer({ headless: true });
    browser = await chromium.connect(server.wsEndpoint());
    let context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(origin);
    const runId = `run-${how.replace(/\W+/g, '-')}`;
    steps.length = 0;
    gone = false;
    assert.equal(await page.evaluate(start(runId), { port, KEY, origin, runId, TASK_KEY }), true);
    await sleep(2000);
    assert.equal(steps.length, 0, 'nothing runs while the page is there');
    gone = true;
    if (how === 'the tab is closed') await page.close({ runBeforeUnload: true });
    else if (how === 'the tab crashes') { const cdp = await context.newCDPSession(page); void cdp.send('Page.crash').catch(() => undefined); }
    else { await server.kill(); server = await chromium.launchServer({ headless: true }); browser = await chromium.connect(server.wsEndpoint()); context = await browser.newContext(); }
    await until(() => steps.length >= 2);
    assert.deepEqual(steps.map(s => s.auth), [`Bearer ${TASK_KEY}`, `Bearer ${TASK_KEY}`], how);
    const back = await collect(context, runId);
    assert.equal(back?.state, 'done', JSON.stringify(back));
    assert.match(back.answer, /Finished while the page was gone\./);
    assert.equal(back.turns[0].tool, 'list');
    console.log(`PASS: ${how}: the computer finished the task and the reopened page got it back`);
    await server.close();
  }
} finally {
  await server?.close().catch(() => undefined);
  await call('/disconnect', {}).catch(() => undefined);
  await sleep(1500);
  helper.kill();
  site.close();
  rmSync(home, { recursive: true, force: true });
}
