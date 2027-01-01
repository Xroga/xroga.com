import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const connect = join(import.meta.dirname, '../../../public/connect');
const KEY = 'k'.repeat(40);
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

test('the Windows connection starts again by itself at sign-in, with the same key, until Disconnect', { skip: process.platform !== 'win32', timeout: 150_000 }, async () => {
  const site = createServer((request, response) => {
    if (request.url === '/connect/windows.ps1') return void response.end(readFileSync(join(connect, 'windows.ps1')));
    response.statusCode = 404; response.end();
  });
  await new Promise<void>(done => site.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
  const home = mkdtempSync(join(tmpdir(), 'xroga-signin-'));
  const port = 47700 + Math.floor(Math.random() * 90);
  // A registry key of the test's own: the person's real sign-in entries are never touched.
  const startup = `HKCU:\\Software\\XrogaTest\\run-${process.pid}-${port}`;
  const ps = (command: string) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' }).trim();
  const env = { ...process.env, LOCALAPPDATA: home, XROGA_KEY: KEY, XROGA_PORT: String(port), XROGA_ORIGIN: origin, XROGA_STARTUP_KEY: startup };
  const helper = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(connect, 'windows.ps1')], { stdio: 'ignore', env, windowsHide: true });
  const call = async (path: string, key = KEY) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${key}`, origin } })).status;
  const up = async () => { for (let at = 0; at < 100; at += 1) { try { return await call('/mode'); } catch { await sleep(500); } } throw new Error('the connection did not start'); };
  const value = () => ps(`(Get-ItemProperty -Path '${startup}' -ErrorAction SilentlyContinue).XrogaConnect`);
  let again: ReturnType<typeof spawn> | undefined;
  try {
    await up();
    for (let at = 0; at < 60 && !value(); at += 1) await sleep(500);
    const command = value();
    assert.match(command, /^powershell\.exe .*-File ".*\\Xroga\\start\.ps1"$/);
    assert.ok(!command.includes(KEY));
    assert.ok(!readFileSync(join(home, 'Xroga', 'start.key'), 'utf8').includes(KEY), 'the key is kept encrypted for this Windows account');

    // The computer is switched off, then the person signs in again: Windows runs exactly the registered command.
    helper.kill();
    await sleep(1500);
    const bare: NodeJS.ProcessEnv = { ...env, XROGA_KEY: '', XROGA_ORIGIN: '' };
    again = spawn(command, { shell: true, stdio: 'ignore', env: bare, windowsHide: true });
    assert.notEqual(await up(), 401, 'the same pairing works with nothing pressed');

    await call('/disconnect');
    for (let at = 0; at < 40 && value(); at += 1) await sleep(500);
    assert.equal(value(), '', 'Disconnect removes the sign-in entry');
    assert.ok(!existsSync(join(home, 'Xroga', 'start.key')));
  } finally {
    await call('/disconnect').catch(() => undefined);
    await sleep(1500);
    helper.kill();
    again?.kill();
    ps(`Remove-Item -Path '${startup}' -Recurse -Force -ErrorAction SilentlyContinue; if (-not (Get-ChildItem 'HKCU:\\Software\\XrogaTest' -ErrorAction SilentlyContinue)) { Remove-Item 'HKCU:\\Software\\XrogaTest' -ErrorAction SilentlyContinue }`);
    site.closeAllConnections(); site.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
});
