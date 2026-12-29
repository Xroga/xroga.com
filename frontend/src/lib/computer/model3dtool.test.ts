import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const tool = fileURLToPath(new URL('../../../public/connect/model3dtool.mjs', import.meta.url));

/** The smallest valid model file: a header, then JSON describing one triangle. */
function glb(): Buffer {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, accessors: [{ count: 3 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }).padEnd(160));
  const head = Buffer.alloc(20);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + json.length, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16);
  return Buffer.concat([head, json]);
}

test('one picture becomes a model through a hosted demo, and a refusal moves on to the next engine', async () => {
  const seen: string[] = [];
  let asked = '', tokens = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x'), [, first, ...rest] = url.pathname.split('/');
    const path = `/${rest.join('/')}`, names = ['preprocess_image', first === 'a' ? 'generate_glb' : 'generate_and_extract_glb'];
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.headers.authorization) tokens++;
      if (path === '/config') return res.end(JSON.stringify({ dependencies: names.map((api_name, id) => ({ id, api_name, targets: [] })) }));
      if (path === '/gradio_api/upload') return res.end('["/tmp/p.png"]');
      if (path === '/gradio_api/queue/join') { asked = names[JSON.parse(body).fn_index]!; seen.push(`${first}:${asked}`); return res.end('{}'); }
      if (path === '/gradio_api/queue/data') {
        const fails = first === 'a' && asked === 'generate_glb';
        const data = asked === 'preprocess_image' ? [{ path: '/tmp/clean.png' }] : [{}, { url: `http://127.0.0.1:${port}/file.glb` }, null];
        return res.end(`data: ${JSON.stringify({ msg: 'process_completed', success: !fails, output: fails ? { error: 'no allowance left' } : { data } })}\n\n`);
      }
      res.end(glb());
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port, work = mkdtempSync(join(tmpdir(), 'xroga-3d-'));
  try {
    writeFileSync(join(work, 'p.png'), 'picture');
    const env = { ...process.env, HF_TOKEN: 'not-a-real-token', XROGA_TRELLIS2: `http://127.0.0.1:${port}/a`, XROGA_TRELLIS: `http://127.0.0.1:${port}/b` };
    const said = await new Promise<string>((done, fail) => execFile(process.execPath, [tool, join(work, 'p.png'), join(work, 'out.glb')], { env, timeout: 60000 }, (error, out) => (error ? fail(error) : done(out))));
    assert.match(said, /trellis2: generate_glb failed: .*no allowance left/);
    assert.match(said, /1 triangles, 0 textures, made by trellis\n/);
    assert.equal(tokens, 0, 'a token never goes to a host that is not one of the three built in');
    assert.deepEqual(readFileSync(join(work, 'out.glb')), glb());
    assert.deepEqual(seen, ['a:preprocess_image', 'a:generate_glb', 'b:preprocess_image', 'b:generate_and_extract_glb']);
  } finally {
    server.close();
    rmSync(work, { recursive: true, force: true });
  }
});
