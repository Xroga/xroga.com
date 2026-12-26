import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createServer as tcp, type AddressInfo } from 'node:net';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const source = readFileSync(fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url)), 'utf8').replace(/^﻿/, '');
const freePort = () => new Promise<number>(resolve => { const s = tcp().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); }); });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('the real Windows helper switches to a newer version inside the same connection', { skip: process.platform !== 'win32', timeout: 180_000 }, async () => {
  let served = source;
  const site = createServer((_, res) => { res.setHeader('content-type', 'text/plain; charset=utf-8'); res.end(served); });
  await new Promise<void>(resolve => site.listen(0, '127.0.0.1', () => resolve()));
  const origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const port = await freePort();
  const key = 'a'.repeat(64);
  const scriptFile = join(tmpdir(), `xroga-update-test-${process.pid}.ps1`);
  writeFileSync(scriptFile, served, 'utf8');
  let printed = '';
  const helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', scriptFile],
    { windowsHide: true, env: { ...process.env, XROGA_KEY: key, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_REMEMBER: '' } });
  helper.stdout.on('data', chunk => { printed += chunk; });
  helper.stderr.on('data', chunk => { printed += chunk; });
  const call = async (path: string, body: unknown = {}) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { origin, authorization: `Bearer ${key}` }, body: JSON.stringify(body) })).json() as Promise<{ ok: boolean; result: Record<string, unknown> }>;
  const info = async () => { for (let i = 0; i < 200; i += 1) { try { return await call('/tool', { tool: 'info', args: {} }); } catch { await wait(300); } } throw new Error(`no helper: ${printed}`); };
  try {
    await info();
    await call('/mode', { mode: 'full' });
    // A second Chrome profile has a key of its own: refused until the person opens its file here, then served by the same connection.
    const second = 'b'.repeat(64), asSecond = () => fetch(`http://127.0.0.1:${port}/tool`, { method: 'POST', headers: { origin, authorization: `Bearer ${second}` }, body: JSON.stringify({ tool: 'info', args: {} }) });
    assert.equal((await asSecond()).status, 401);
    const joining = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', scriptFile],
      { windowsHide: true, env: { ...process.env, XROGA_KEY: second, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_REMEMBER: '' } });
    await new Promise(resolve => joining.once('exit', resolve));
    assert.equal((await (await asSecond()).json() as { result: { mode: string } }).result.mode, 'full');
    assert.equal((await info()).result.mode, 'full', 'the first browser stays connected');
    assert.equal((await call('/update')).result.updating, false, 'the same version stays');
    served = source.replace("if ($env:XROGA_PORT)", "Write-Host 'NEWER VERSION'\nif ($env:XROGA_PORT)");
    assert.equal((await call('/update')).result.updating, true);
    await wait(1500);
    assert.equal((await info()).result.mode, 'full', printed);
    assert.match(printed, /NEWER VERSION/);
    served = 'this is ( not a script';
    assert.equal((await call('/update')).result.updating, false, 'a broken download is never started');
    assert.equal((await asSecond()).status, 200, 'an updated helper still knows both browsers');
    await call('/disconnect');
    await wait(500);
    assert.equal(existsSync(join(process.env.LOCALAPPDATA!, 'Xroga', `also-${port}`)), false);
  } finally {
    helper.kill();
    site.close();
  }
});
