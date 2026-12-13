import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { runTransfer } from './transfer';

const windows = process.platform === 'win32';
/** Runs the command in the same shell the helper uses. */
const shell = (command: string) => new Promise<{ exitCode: number | null; output: string }>(resolve => {
  const child = windows ? spawn('powershell.exe', ['-NoProfile', '-Command', command]) : spawn('bash', ['-c', command]);
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  child.on('close', exitCode => resolve({ exitCode, output }));
});

test('a real file goes up and comes down again with the real commands, and the address stays out of the result', async t => {
  if (!windows) { try { execFileSync('curl', ['--version']); } catch { return t.skip('no curl here'); } }
  const folder = mkdtempSync(join(tmpdir(), 'xroga-transfer-'));
  let stored = Buffer.alloc(0);
  const server = createServer((request, response) => {
    if (request.method === 'PUT') { const parts: Buffer[] = []; request.on('data', part => parts.push(part)); request.on('end', () => { stored = Buffer.concat(parts); response.end(); }); }
    else response.end(stored);
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${(server.address() as { port: number }).port}/it's here?X-Amz-Signature=abc&x=1`.replace(' ', '%20');
  try {
    const source = join(folder, "Ann's notes [1].txt");
    writeFileSync(source, 'hello from the first computer');
    const deps = {
      api: async (body: Record<string, unknown>) => ({ name: "Ann's notes [1].txt", url: address, bytes: stored.length, sent: body.action }),
      run: async (command: string) => ({ ok: true, result: await shell(command) }),
      windows,
    };
    const sent = await runTransfer({ send: source }, true, deps);
    assert.equal(sent.ok, true, sent.error);
    assert.equal(stored.toString(), 'hello from the first computer');
    assert.doesNotMatch(JSON.stringify(sent), /Signature/);
    const into = join(folder, 'in');
    for (const saved of ["Ann's notes [1].txt", windows ? "Ann's notes [1] (2).txt" : "2 Ann's notes [1].txt"]) {
      const got = await runTransfer({ get: "Ann's notes [1].txt", to: into }, true, deps);
      assert.equal(got.ok, true, got.error);
      assert.equal(readFileSync(join(into, saved), 'utf8'), 'hello from the first computer');
    }
    const missing = await runTransfer({ send: join(folder, 'nothing') }, true, deps);
    assert.equal(missing.ok, false);
  } finally { server.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('an approval asked by the computer is passed on, and nothing is asked of the server first', async () => {
  let asked = false;
  const answer = await runTransfer({ send: '~/a.txt' }, false, { windows, api: async () => { asked = true; return {}; }, run: async () => ({ ok: false, needsApproval: true }) });
  assert.equal(answer.needsApproval, true);
  assert.equal(asked, false);
});
