import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withDockerfile } from './runPlan';
import { SERVER_DATA } from './serverData';
import { SERVER_RUNTIME, serverEntry } from './serverRuntime';

const boot = (files: Record<string, string>, entry: string) => new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + `load(${JSON.stringify(entry)});return serve;`)(
  files, (name: string) => files[name]!.replace('export default', 'module.exports.default ='), () => {}, { crypto: {} }) as
  (method: string, url: string, body?: string) => Promise<{ status: number; body: string; headers: Record<string, string> }>;

test('redis answers both client packages, with expiry', async () => {
  const databaseFor = new Function(SERVER_DATA + 'return databaseFor;')() as (name: string) => Promise<any>;
  const one = (await databaseFor('redis')).createClient();
  await one.connect();
  await one.set('a', '1', { EX: 100 });
  assert.equal(await one.incr('a'), 2);
  assert.ok((await one.ttl('a')) > 0);
  await one.hSet('u', { name: 'tea' });
  assert.deepEqual(await one.hGetAll('u'), { name: 'tea' });
  await one.zAdd('z', [{ score: 2, value: 'b' }, { score: 1, value: 'a' }]);
  assert.deepEqual(await one.zRange('z', 0, -1), ['a', 'b']);
  assert.deepEqual(await one.multi().set('k', 'v').get('k').exec(), ['OK', 'v']);
  const Redis = await databaseFor('ioredis');
  const two = new Redis();
  assert.equal(await two.set('n', 'x', 'PX', 1, 'NX'), 'OK');
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(await two.get('n'), null);
  assert.equal(await two.get('k'), 'v');
});

test('a worker answers with its variables, its KV and its public files', async () => {
  const files = {
    'wrangler.toml': '[vars]\nNAME = "Tea"\n[[kv_namespaces]]\nbinding = "NOTES"\n',
    'src/index.js': 'export default { async fetch(req, env) { const u = new URL(req.url); if (u.pathname === "/api") { if (req.method === "POST") await env.NOTES.put("n", await req.text()); return Response.json({ name: env.NAME, note: await env.NOTES.get("n") }); } return new Response("no", { status: 404 }); } };',
    'public/index.html': '<h1>Hi</h1>',
  };
  assert.equal(serverEntry(files), 'src/index.js');
  const serve = boot(files, 'src/index.js');
  assert.equal((await serve('GET', '/')).body, '<h1>Hi</h1>');
  assert.equal((await serve('POST', '/api', 'milk')).body, '{"name":"Tea","note":"milk"}');
  assert.equal((await serve('GET', '/zzz')).status, 404);
});

test('a server download lists its settings and starts what it needs', () => {
  const out = withDockerfile({ 'package.json': '{"scripts":{"start":"node server.js"}}', 'server.js': "const e=require('express');const {Pool}=require('pg');require('redis');process.env.API_KEY;process.env['PORT']" });
  assert.match(out['.env.example']!, /API_KEY=\nPORT=\nPOSTGRES_PASSWORD=/);
  assert.match(out['compose.yaml']!, /image: redis:7-alpine[\s\S]*image: postgres:17-alpine/);
  assert.ok(out.Dockerfile);
});
