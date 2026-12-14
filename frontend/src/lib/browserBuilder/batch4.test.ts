import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataWarnings, staticProblems } from './guards';
import { HELPERS, withHelpers } from './helpers';
import { programDocument } from './programs';
import { withDockerfile } from './runPlan';
import { SERVER_DATA } from './serverData';
import { SERVER_RUNTIME, serverEntry } from './serverRuntime';

const boot = (files: Record<string, string>, entry: string) => new Function('files', 'compiled', 'note', 'window', SERVER_RUNTIME + `load(${JSON.stringify(entry)});return serve;`)(
  files, (name: string) => files[name]!.replace('export default', 'module.exports.default ='), () => {}, { crypto: {} }) as
  (method: string, url: string, body?: string) => Promise<{ status: number; body: string; headers: Record<string, string> }>;

test('redis answers both client packages, with expiry', async () => {
  const databaseFor = new Function(SERVER_DATA + 'return databaseFor;')() as (name: string) => Promise<ReturnType<typeof JSON.parse>>;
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

test('redis covers hashes, sets, sorted sets and consumer groups', async () => {
  const databaseFor = new Function(SERVER_DATA + 'return databaseFor;')() as (name: string) => Promise<ReturnType<typeof JSON.parse>>;
  const r = (await databaseFor('redis')).createClient();
  await r.mSet(['x', '1', 'y', '2']);
  assert.equal(await r.getDel('x'), '1');
  assert.equal(await r.type('y'), 'string');
  await r.hSet('h', { a: '1', b: '2' });
  assert.deepEqual(await r.hmGet('h', ['b', 'z']), ['2', null]);
  await r.sAdd('s1', ['a', 'b']); await r.sAdd('s2', ['b', 'c']);
  assert.deepEqual(await r.sInter(['s1', 's2']), ['b']);
  await r.zAdd('board', [{ score: 5, value: 'ann' }, { score: 9, value: 'bo' }]);
  assert.equal(await r.zRevRank('board', 'bo'), 0);
  assert.deepEqual(await r.zRangeByScore('board', '(5', '+inf'), ['bo']);
  await r.xGroupCreate('jobs', 'g', '0', { MKSTREAM: true });
  await r.xAdd('jobs', '*', { n: '1' });
  const read = await r.xReadGroup('g', 'w1', { key: 'jobs', id: '>' });
  assert.equal(read[0].messages[0].message.n, '1');
  assert.equal(await r.xAck('jobs', 'g', read[0].messages[0].id), 1);
  assert.equal(await r.xReadGroup('g', 'w1', { key: 'jobs', id: '>' }), null);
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

test('a worker gets workflows, rate limits, vectors and a named service', async () => {
  const files = {
    'wrangler.toml': '[[workflows]]\nname = "order-flow"\nbinding = "ORDERS"\nclass_name = "OrderFlow"\n[[ratelimits]]\nname = "LIMIT"\nnamespace_id = "1"\nsimple = { limit = 1, period = 60 }\n[[vectorize]]\nbinding = "INDEX"\nindex_name = "docs"\n[[services]]\nbinding = "SELF"\nservice = "shop"\n[ai]\nbinding = "AI"\n',
    'src/index.js': "var cf = require('cloudflare:workers'); class OrderFlow { constructor(ctx, env) { this.env = env; } async run(event, step) { return step.do('price', async () => event.payload.n * 2); } } module.exports.OrderFlow = OrderFlow; export default { async fetch(req, env) { const u = new URL(req.url); if (u.pathname === '/inner') return new Response('inner'); const run = await env.ORDERS.create({ id: 'o1', params: { n: 21 } }); await new Promise((r) => setTimeout(r, 20)); const a = await env.LIMIT.limit({ key: 'x' }), b = await env.LIMIT.limit({ key: 'x' }); await env.INDEX.upsert([{ id: 'near', values: [1, 0] }, { id: 'far', values: [0, 1] }]); const found = await env.INDEX.query([1, 0.1], { topK: 1 }); let ai = ''; try { await env.AI.run('m', {}); } catch (e) { ai = e.message; } return Response.json({ flow: await run.status(), a: a.success, b: b.success, hit: found.matches[0].id, inner: await (await env.SELF.fetch('/inner')).text(), ai }); } };",
  };
  const sent = JSON.parse((await boot(files, 'src/index.js')('GET', '/api')).body);
  assert.deepEqual(sent.flow, { status: 'complete', output: 42 });
  assert.deepEqual([sent.a, sent.b, sent.hit, sent.inner], [true, false, 'near', 'inner']);
  assert.match(sent.ai, /published/);
});

test('data helpers read other formats and answer the usual analytics questions', async () => {
  const d = new Function(HELPERS['xroga-data']!.body + `return { ${HELPERS['xroga-data']!.names.join(', ')} };`)() as Record<string, ReturnType<typeof JSON.parse>>;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => new Response(url === 'x' ? '<r><item><name>Tea &amp; co</name></item></r>' : url === 'j' ? '{"a":1}\n{"a":2}\n' : new Blob(['a,b\n1,2\n']).stream().pipeThrough(new CompressionStream('gzip')))) as typeof fetch;
  try {
    assert.deepEqual(await d.readRecords('x'), [{ name: 'Tea & co' }]);
    assert.deepEqual(await d.readRecords('j'), [{ a: 1 }, { a: 2 }]);
    assert.deepEqual(await d.readRecords('g'), [{ a: '1', b: '2' }]);
  } finally { globalThis.fetch = real; }
  const events = [{ user: 'a', event: 'view', time: '2026-01-01' }, { user: 'a', event: 'buy', time: '2026-01-09' }, { user: 'b', event: 'view', time: '2026-01-01' }];
  assert.deepEqual(d.funnel(events, ['view', 'buy']).map((r: { users: number }) => r.users), [2, 1]);
  assert.deepEqual(d.retention(events)[0].returned, [2, 1]);
  assert.equal(d.correlation([{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }], 'x', 'y'), 1);
  assert.deepEqual(d.quantiles([1, 2, 3, 4, 5], [0.5]), [3]);
  const series = Array.from({ length: 100 }, (_, x) => ({ x, y: x === 50 ? 99 : 0 }));
  const few = d.sampleSeries(series, 'x', 'y', 10);
  assert.equal(few.length, 10);
  assert.ok(few.some((r: { y: number }) => r.y === 99));
  assert.equal(d.freshness([{ at: '2000-01-01' }], 'at', 24).fresh, false);
});

test('a metric is defined once and models show what they read', async () => {
  const m = new Function(HELPERS['xroga-models']!.body + 'return { lineage, readMetric };')() as Record<string, ReturnType<typeof JSON.parse>>;
  const fs = { readdirSync: () => ['totals.sql'], readFileSync: (p: string) => p === 'metrics.json' ? '[{"name":"revenue","model":"totals","agg":"sum","column":"total"}]' : "select * from {{ ref('orders') }}" };
  assert.deepEqual(m.lineage(fs), { totals: ['orders'] });
  const asked: string[] = [];
  await m.readMetric({ query: async (text: string) => { asked.push(text); return { rows: [] }; } }, fs, 'revenue', 'city');
  assert.equal(asked[0], 'select city, sum(total) as revenue from totals group by city order by city');
});

test('redis places, bits, vectors and pattern messages; keys rotate; actions are guarded', async () => {
  const databaseFor = new Function(SERVER_DATA + 'return databaseFor;')() as (name: string) => Promise<ReturnType<typeof JSON.parse>>;
  const r = (await databaseFor('redis')).createClient();
  await r.geoAdd('shops', [{ longitude: 55.27, latitude: 25.2, member: 'dubai' }, { longitude: 54.37, latitude: 24.45, member: 'abudhabi' }]);
  assert.deepEqual(await r.geoSearch('shops', { longitude: 55.3, latitude: 25.2 }, { radius: 20, unit: 'km' }), ['dubai']);
  await r.setBit('seen', 7, 1);
  assert.deepEqual([await r.getBit('seen', 7), await r.bitCount('seen')], [1, 1]);
  await r.vAdd('v', [1, 0], 'a'); await r.vAdd('v', [0, 1], 'b');
  assert.deepEqual(await r.vSim('v', [0.9, 0.1], { COUNT: 1 }), ['a']);
  const got: string[] = [];
  await r.pSubscribe('news.*', (m: string) => got.push(m));
  assert.equal(await r.publish('news.uk', 'hi'), 1);
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(got, ['hi']);

  const keys = new Function(HELPERS['xroga-keys']!.body + 'return { proxyRequest };')() as Record<string, ReturnType<typeof JSON.parse>>;
  const used: string[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => { const auth = (init.headers as Record<string, string>).Authorization!; used.push(auth); return new Response('{}', { status: auth.endsWith('old') ? 401 : 200 }); }) as typeof fetch;
  try {
    const answer = await keys.proxyRequest(new Request('http://app/api/keys/w/now'), { K: 'old,new' }, { w: { base: 'https://api.test/v1', env: 'K' } }, '/api/keys/');
    assert.equal(answer.status, 200);
    assert.deepEqual(used, ['Bearer old', 'Bearer new']);
  } finally { globalThis.fetch = real; }

  const files = withHelpers({ 'server.js': "const express = require('express'); const { restApi } = require('./xroga-rest.js'); const app = express(); app.use('/api', restApi(express, {}, {}, { scope: (req) => req.headers['x-user'] ? { user_id: req.headers['x-user'] } : null, actions: { double: (input, at) => ({ n: input.n * 2, who: at.own.user_id }) } })); app.listen(3000);" });
  const ask = boot(files, 'server.js') as (method: string, url: string, body?: string, headers?: Record<string, string>) => Promise<{ status: number; body: string }>;
  assert.equal((await ask('POST', '/api/actions/double', '{"n":2}')).status, 401);
  assert.deepEqual(JSON.parse((await ask('POST', '/api/actions/double', '{"n":2}', { 'x-user': 'u1', 'content-type': 'application/json' })).body), { n: 4, who: 'u1' });
});

test('a server download lists its settings and starts what it needs', () => {
  const out = withDockerfile({ 'package.json': '{"scripts":{"start":"node server.js"}}', 'server.js': "const e=require('express');const {Pool}=require('pg');require('redis');process.env.API_KEY;process.env['PORT']" });
  assert.match(out['.env.example']!, /API_KEY=\nPORT=\nPOSTGRES_PASSWORD=/);
  assert.match(out['compose.yaml']!, /image: redis:7-alpine[\s\S]*image: postgres:17-alpine/);
  assert.ok(out.Dockerfile);
});

test('database changes are checked, and a secret with a public name is refused', () => {
  const base = { 'migrations/1.sql': 'create table t(id int);' };
  assert.deepEqual(dataWarnings({ ...base, 'migrations/2.sql': 'alter table t drop column a; delete from t where id = 1;' }, base), ['migrations/2.sql removes a column. Back up the data before running it.']);
  assert.match(staticProblems({ 'migrations/2.sql': 'alter table t add column n text not null;' }, base).join(), /no default/);
  assert.equal(staticProblems({ 'migrations/2.sql': "alter table t add column n text not null default '';" }, base).length, 0);
  assert.match(staticProblems({ 'src/a.ts': 'const k = import.meta.env.VITE_SECRET_KEY;' }).join(), /anyone can read/);
});

test('a helper is written only when the build imports it, in the importing style', () => {
  const out = withHelpers({ 'server.js': "const { restApi } = require('./xroga-rest.js');", 'src/App.tsx': "import { openSql } from './xroga-sql';" });
  assert.match(out['xroga-rest.js']!, /module\.exports = \{ restApi \}/);
  assert.match(out['src/xroga-sql.js']!, /export \{ openSql \}/);
  assert.equal(out['xroga-data.js'], undefined);
});

test('every library the builder writes is valid JavaScript in a page and in Node', () => {
  for (const name of Object.keys(HELPERS)) {
    const page = withHelpers({ 'index.html': `<script src="${name}.js"></script>` })[`${name}.js`];
    if (!HELPERS[name]!.needs) assert.doesNotThrow(() => new Function('window', page!), name);
    const node = withHelpers({ 'server.js': `require('./${name}.js')` })[`${name}.js`]!;
    assert.doesNotThrow(() => new Function('require', 'module', node), name);
    assert.doesNotThrow(() => new Function(node), name);
  }
});

test('the server preview code parses inside the block it runs in, so no name is declared twice', () => {
  // In the frame it sits inside an if-block, where two declarations of one name stop every server preview.
  assert.doesNotThrow(() => new Function('files', `if(files){${SERVER_RUNTIME}${SERVER_DATA}}`));
});

test('incremental sync asks only for what is new, in each mode, and says which fields are new', async () => {
  const code = withHelpers({ 'server.js': "require('./xroga-data.js')" })['xroga-data.js']!;
  const asked: string[] = [];
  const pages = [[{ id: 1, at: '1', n: 'a' }], [{ id: 1, at: '2', n: 'b' }, { id: 2, at: '3', n: 'c', extra: 1 }]];
  const fetch = async (address: string) => { asked.push(address); return new Response(JSON.stringify(pages[asked.length === 1 ? 0 : 1])); };
  type Sync = { syncRows: (url: string, options: object) => Promise<{ rows: unknown[]; cursor: string; newColumns: string[] }> };
  const run = () => { asked.length = 0; const loaded = { exports: {} as Sync }; new Function('module', 'fetch', code)(loaded, fetch); return loaded.exports; };
  for (const [mode, count] of [['merge', 2], ['append', 3], ['replace', 2]] as const) {
    let kept: unknown;
    const { syncRows } = run();
    const options = { cursor: 'at', mode, load: async () => kept, save: async (next: unknown) => { kept = next; } };
    await syncRows('/api/items', options);
    const second = await syncRows('/api/items', options);
    assert.equal(asked[1], '/api/items?since=1');
    assert.equal(second.rows.length, count, mode);
    assert.equal(second.cursor, '3');
    assert.deepEqual(second.newColumns, ['extra']);
  }
});

test('a file a page saves is not opened as another page, nor reported as a dead button', () => {
  const made = programDocument({ 'package.json': '{"dependencies":{"express":"4"}}', 'server.js': "require('express')().listen(3000)" }, 'n1')!;
  assert.match(made, /\(blob\|data\|mailto\|tel\|sms\|javascript\):/);
  assert.match(made, /!window\.__saved/);
});
