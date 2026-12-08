// Runs the real Windows connection program against a temporary folder. Windows only.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const script = join(import.meta.dirname, '../../frontend/public/connect/windows.ps1');
const key = 'k'.repeat(43), port = 47991, origin = 'https://xroga.com';

function call(path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body ?? {}));
    const req = request({ host: '127.0.0.1', port, path, method: headers.method ?? 'POST', headers: { origin, authorization: `Bearer ${key}`, 'content-type': 'application/json', 'content-length': data.length, ...headers } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, body: text ? JSON.parse(text) : null }); });
    });
    req.on('error', reject);
    req.end(data);
  });
}
const tool = (name, args, approved) => call('/tool', { tool: name, args, approved }).then(answer => answer.body);
const mode = value => call('/mode', { mode: value });

test('the Windows connection works, asks when it must and refuses what it must', { skip: process.platform !== 'win32', timeout: 180_000 }, async t => {
  const folder = mkdtempSync(join(tmpdir(), 'xroga-test-'));
  // Safety: the program is given a made-up user folder inside the temporary one, and no test ever names a real folder.
  const home = join(folder, 'home');
  mkdirSync(join(home, 'Downloads'), { recursive: true });
  writeFileSync(join(home, 'Downloads', 'keep.bin'), 'keep');
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { env: { ...process.env, XROGA_KEY: key, XROGA_PORT: String(port), USERPROFILE: home } });
  let log = '';
  child.stdout.on('data', data => { log += data; });
  child.stderr.on('data', data => { log += data; });
  t.after(() => { child.kill(); rmSync(folder, { recursive: true, force: true }); });
  for (let i = 0; i < 150 && !log.includes('connected to this computer'); i += 1) await new Promise(r => setTimeout(r, 200));
  assert.match(log, /connected to this computer/);

  // Only the paired Xroga page is answered.
  assert.equal((await call('/tool', { tool: 'info' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/tool', { tool: 'info' }, { host: 'evil.example' })).status, 403);
  assert.equal((await call('/tool', { tool: 'info' }, { authorization: 'Bearer wrong' })).status, 401);
  const preflight = await call('/tool', null, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['access-control-allow-origin'], origin);
  assert.equal((await tool('info')).result.mode, 'ask');

  // Ask mode: reading is free, changing is not.
  const file = join(folder, 'नोट्स', 'a.txt');
  assert.equal((await tool('write', { path: file, text: 'one\ntwo\n' })).needsApproval, true);
  assert.equal(existsSync(file), false);
  assert.equal((await tool('write', { path: file, text: 'one\ntwo नमस्ते\n' }, true)).ok, true);
  assert.equal(readFileSync(file, 'utf8'), 'one\ntwo नमस्ते\n');
  assert.match((await tool('read', { path: file })).result.text, /नमस्ते/);

  // Auto mode: edits run, deleting and changing commands still ask.
  await mode('auto');
  assert.equal((await tool('edit', { path: file, old: 'one', new: 'ONE' })).ok, true);
  assert.match((await tool('edit', { path: file, old: String.fromCharCode(10), new: 'x' })).error ?? '', /exactly once/);
  assert.equal((await tool('delete', { path: file })).needsApproval, true);
  assert.equal((await tool('run', { command: 'Remove-Item -Recurse x' })).needsApproval, true);
  assert.equal((await tool('run', { command: 'dir; Remove-Item x' })).needsApproval, true);
  for (const command of [['whoami', 'Remove-Item x'].join(String.fromCharCode(10)), ['dir', 'calc'].join(String.fromCharCode(13)), 'cat C:/Users/*/.s*/id*', 'git branch -D main', 'git diff --output=x', 'whoami > x', 'dir']) {
    assert.equal((await tool('run', { command })).needsApproval, true, JSON.stringify(command));
  }
  assert.equal((await tool('run', { command: 'whoami' })).result.exitCode, 0);

  // Full access: everything runs.
  await mode('full');
  const moved = join(folder, 'b.txt');
  assert.equal((await tool('move', { path: file, to: moved })).ok, true);
  writeFileSync(join(folder, 'copy.txt'), readFileSync(moved));
  assert.equal((await tool('duplicates', { path: folder })).result.groups.length, 1);
  assert.equal((await tool('search', { path: folder, name: '*.txt', text: 'नमस्ते' })).result.matches.length, 2);
  assert.equal((await tool('largest', { path: folder })).result.files, 3);
  const ran = (await tool('run', { command: 'Write-Output "hi नमस्ते"; Write-Output "[$env:XROGA_KEY]"; exit 3', cwd: folder })).result;
  assert.equal(ran.exitCode, 3);
  assert.match(ran.output, /hi नमस्ते/);
  assert.match(ran.output, /\[\]/, 'commands cannot read the pairing key');
  const long = (await tool('run', { command: 'Start-Sleep 60', waitMs: 500 })).result;
  assert.equal(long.running, true);
  assert.equal((await tool('kill', { id: long.id })).result.running, false);
  assert.equal((await tool('delete', { path: moved })).result.recycled, true);
  assert.equal(existsSync(moved), false);

  // Never, in any mode.
  mkdirSync(join(folder, '.ssh'));
  writeFileSync(join(folder, '.ssh', 'id_rsa'), 'secret');
  assert.match((await tool('read', { path: join(folder, '.ssh', 'id_rsa') })).error, /passwords or keys/);
  assert.match((await tool('read', { path: `${moved}:hidden` })).error, /streams/);
  // Neither a linked folder higher up the path nor a link to a link gets round it.
  symlinkSync(join(folder, '.ssh'), join(folder, 'shortcut'), 'junction');
  symlinkSync(folder, join(home, 'above'), 'junction');
  writeFileSync(join(folder, '.ssh', 'config'), 'Host secret-host');
  for (const path of [join(folder, 'shortcut', 'config'), join(home, 'above', 'shortcut', 'config'), join(home, 'above', '.ssh', 'new.txt')]) {
    assert.match((await tool('read', { path })).error ?? '', /passwords or keys/, path);
  }
  assert.equal((await tool('search', { path: folder, text: 'secret-host' })).result.matches.length, 0);
  // Old short names (SSH~1), where Windows still makes them.
  const short = execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${join(folder, '.ssh')}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();
  if (/~\d/.test(short.split('\\').pop())) assert.match((await tool('read', { path: `${short}\\config` })).error ?? '', /passwords or keys/, short);
  else t.diagnostic('short names are off on this drive; that case was not exercised');
  for (const path of [home, join(home, 'Downloads'), folder]) {
    assert.match((await tool('delete', { path })).error ?? '', /refused/, path);
    assert.match((await tool('move', { path, to: `${folder}-moved` })).error ?? '', /refused/, path);
  }
  assert.equal(existsSync(join(home, 'Downloads', 'keep.bin')), true);
  // Full access does not ask, also for removing a folder with its contents.
  mkdirSync(join(folder, 'old', 'deep'), { recursive: true });
  assert.equal((await tool('run', { command: 'Remove-Item -Recurse -Force old', cwd: folder })).result.exitCode, 0);
  assert.equal(existsSync(join(folder, 'old')), false);
  // A file of any size is read in pieces.
  writeFileSync(join(folder, 'big.log'), `${'x'.repeat(25_000_000)}END`);
  const piece = (await tool('read', { path: join(folder, 'big.log'), from: 25_000_000 })).result;
  assert.equal(piece.text, 'END');
  assert.equal(piece.more, false);
  await mode('auto');
  assert.equal((await tool('open', { target: 'notepad' })).needsApproval, true);
  await mode('full');
  writeFileSync(join(folder, '.env'), 'NAME=app\nAPI_KEY=abc123\n');
  const env = (await tool('read', { path: join(folder, '.env') })).result.text;
  assert.match(env, /NAME=app/);
  assert.doesNotMatch(env, /abc123/);

  await call('/disconnect', {});
  await new Promise(resolve => child.on('exit', resolve));
});
