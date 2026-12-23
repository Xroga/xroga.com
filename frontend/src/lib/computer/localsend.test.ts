import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createSecure } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../../../public/connect/localsend.ps1', import.meta.url));
const read = (request: IncomingMessage) => new Promise<Buffer>(resolve => { const parts: Buffer[] = []; request.on('data', part => parts.push(part as Buffer)); request.on('end', () => resolve(Buffer.concat(parts))); });
const send = (args: string[]) => new Promise<{ code: number; out: string }>(resolve => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `& '${script.replace(/'/g, "''")}' ${args.join(' ')}`], { timeout: 50_000 }, (error, out, err) => resolve({ code: error ? 1 : 0, out: out + err })));

/** A certificate a device makes for itself, as LocalSend does. */
function selfMade() {
  const part = (tag: number, ...of: Buffer[]) => { const data = Buffer.concat(of), n = data.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), data]); };
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const how = part(0x30, Buffer.from('06092a864886f70d01010b0500', 'hex'));
  const name = part(0x30, part(0x31, part(0x30, Buffer.from('0603550403', 'hex'), part(0x0c, Buffer.from('LocalSend User')))));
  const time = (at: string) => part(0x17, Buffer.from(at));
  const body = part(0x30, part(0x02, Buffer.from([1])), how, name, part(0x30, time('250101000000Z'), time('450101000000Z')), name, publicKey.export({ type: 'spki', format: 'der' }));
  const der = part(0x30, body, how, part(0x03, Buffer.from([0]), sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, cert: `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`, fingerprint: createHash('sha256').update(der).digest('hex') };
}

/** A receiver that speaks LocalSend's protocol and keeps what arrives. */
async function receiver(answer = 200, own?: { key: string; cert: string }, fingerprint?: string, changeTo?: { key: string; cert: string }) {
  const got: Record<string, string> = {}, asked: Array<{ files: Record<string, { fileName: string; size: number }>; info: { alias: string } }> = [];
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url!, 'http://x'), data = await read(request);
    if (url.pathname === '/api/localsend/v2/info') {
      if (changeTo && 'setSecureContext' in server) server.setSecureContext(changeTo);
      return response.end(JSON.stringify({ alias: 'Test phone', version: '2.0', deviceModel: 'Pixel', deviceType: 'mobile', fingerprint }));
    }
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
  };
  const server = own ? createSecure({ ...own }, handle) : createServer(handle);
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

test('over the encrypted way files go only to the device whose key was seen first and that names it as its own', { skip: process.platform !== 'win32' }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'xroga-ls-')), file = join(folder, 'a.txt');
  writeFileSync(file, 'private');
  const phone = selfMade(), other = selfMade();
  const [good, posing, swapped, plain] = await Promise.all([receiver(200, phone, phone.fingerprint), receiver(200, other, phone.fingerprint), receiver(200, phone, phone.fingerprint, other), receiver()]);
  try {
    const [sent, posed, stepped, open] = await Promise.all([good, posing, swapped, plain].map(to => send(['-Mode Send', `-To ${to.at}`, `-Path '${file}'`])));
    assert.match(sent!.out, /1 of 1 file\(s\) arrived on Test phone/);
    assert.equal(good.got.f1, createHash('sha256').update('private').digest('hex'));
    assert.equal(posed!.code, 1); assert.match(posed!.out, /posing as someone else/);
    assert.equal(stepped!.code, 1);
    assert.equal(open!.code, 1);
    for (const none of [posing, swapped, plain]) { assert.deepEqual(none.asked, []); assert.deepEqual(none.got, {}); }
  } finally { for (const one of [good, posing, swapped, plain]) one.close(); rmSync(folder, { recursive: true, force: true }); }
});
