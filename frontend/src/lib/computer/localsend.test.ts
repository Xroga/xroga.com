import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../../../public/connect/localsend.ps1', import.meta.url));
const read = (request: IncomingMessage) => new Promise<Buffer>(resolve => { const parts: Buffer[] = []; request.on('data', part => parts.push(part as Buffer)); request.on('end', () => resolve(Buffer.concat(parts))); });
const send = (args: string[]) => new Promise<{ code: number; out: string }>(resolve => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `& '${script.replace(/'/g, "''")}' ${args.join(' ')}`], { timeout: 50_000 }, (error, out, err) => resolve({ code: error ? 1 : 0, out: out + err })));

/** A receiver that speaks LocalSend's protocol and keeps what arrives. */
async function receiver(answer = 200) {
  const got: Record<string, string> = {}, asked: Array<{ files: Record<string, { fileName: string; size: number }>; info: { alias: string } }> = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://x'), data = await read(request);
    if (url.pathname === '/api/localsend/v2/info') return response.end(JSON.stringify({ alias: 'Test phone', version: '2.0', deviceModel: 'Pixel', deviceType: 'mobile' }));
    if (url.pathname === '/api/localsend/v2/prepare-upload') {
      asked.push(JSON.parse(data.toString('utf8')));
      response.statusCode = answer === 401 && url.searchParams.get('pin') === '12 & 3' ? 200 : answer;
      return response.end(response.statusCode === 200 ? JSON.stringify({ sessionId: 's/1', files: Object.fromEntries(Object.keys(asked.at(-1)!.files).map(id => [id, `t&${id}`])) }) : '');
    }
    if (url.pathname === '/api/localsend/v2/upload' && url.searchParams.get('sessionId') === 's/1' && url.searchParams.get('token') === `t&${url.searchParams.get('fileId')}`) {
      got[url.searchParams.get('fileId')!] = createHash('sha256').update(data).digest('hex');
      return response.end();
    }
    response.statusCode = 400; response.end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { at: `127.0.0.1:${(server.address() as AddressInfo).port}`, got, asked, close: () => server.close() };
}

test('files of any name and kind arrive whole on a LocalSend device, and a refusal is said plainly', { skip: process.platform !== 'win32' }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'xroga-ls-'));
  const big = randomBytes(6_000_000), names = [join(folder, "it's a poster & ünï.png"), join(folder, 'empty.txt')];
  writeFileSync(names[0]!, big); writeFileSync(names[1]!, 'x');
  const paths = names.map(name => `'${name.replace(/'/g, "''")}'`).join(',');
  const [ok, no, pin] = await Promise.all([receiver(), receiver(403), receiver(401)]);
  try {
    const [sent, refused, locked, opened] = await Promise.all([
      send(['-Mode Send', `-To ${ok.at}`, '-Protocol http', `-Path ${paths}`]),
      send(['-Mode Send', `-To ${no.at}`, '-Protocol http', `-Path ${paths}`]),
      send(['-Mode Send', `-To ${pin.at}`, '-Protocol http', `-Path ${paths}`]),
      send(['-Mode Send', `-To ${pin.at}`, '-Protocol http', `-Path ${paths}`, "-Pin '12 & 3'"]),
    ]);
    assert.match(sent.out, /2 of 2 file\(s\) arrived on Test phone/);
    assert.equal(ok.got.f1, createHash('sha256').update(big).digest('hex'));
    assert.equal(ok.asked[0]!.files.f1!.fileName, "it's a poster & ünï.png");
    assert.equal(ok.asked[0]!.files.f1!.size, big.length);
    assert.equal(refused.code, 1); assert.match(refused.out, /declined/); assert.deepEqual(no.got, {});
    assert.match(locked.out, /wants a PIN/);
    assert.match(opened.out, /2 of 2/);
  } finally { ok.close(); no.close(); pin.close(); rmSync(folder, { recursive: true, force: true }); }
});
