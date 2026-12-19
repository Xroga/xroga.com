// Runs the REAL migration and the REAL PostgresOperationStore against a real Postgres engine (PGlite, WASM).
// Usage: PGLITE_DIR=<dir containing node_modules/@electric-sql/pglite> npx tsx scripts/operationStorePostgres.check.ts
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { PostgresContentStore } from '../src/browserOps/contentStore.js';
import { createHash } from 'node:crypto';
import { PostgresOperationStore } from '../src/browserOps/operationStore.js';
import { OperationExecutor, OperationFailure } from '../src/browserOps/operationExecutor.js';

const req = createRequire(`${process.env.PGLITE_DIR}/x.js`);
const { PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href);
const db = new PGlite();
await db.exec(`create role anon; create role authenticated;`);
await db.exec(readFileSync(new URL('../../supabase/migrations/20261218180000_run_operations.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../../supabase/migrations/20261219120000_run_content.sql', import.meta.url), 'utf8'));
// The store only needs pool.query(text, params) -> { rows }.
const pool = { query: (t: string, p?: unknown[]) => db.query(t, p as any[]) } as any;
const store = new PostgresOperationStore(pool);
const U = '11111111-1111-1111-1111-111111111111', V = '22222222-2222-2222-2222-222222222222', R = '33333333-3333-3333-3333-333333333333';
const mk = (o: any) => ({ ownerId: U, runId: R, kind: 'plugin-read', effect: 'read', resourceKey: 'k', toolCallId: null, parentId: null, input: {}, traceId: 't', ...o });
let n = 0; const ok = (m: string) => console.log(`ok ${++n} ${m}`);

const a = await store.create(mk({ idempotencyKey: 'a' }));
const a2 = await store.create(mk({ idempotencyKey: 'a' }));
assert.equal(a.operation.id, a2.operation.id); ok('create idempotent through node');
const c1 = await store.claim(U, a.operation.id, 'w1'); assert.equal(c1?.fence, 1); ok('claim fence 1');
assert.equal(await store.claim(V, a.operation.id, 'x'), null); ok('other tenant cannot claim');
assert.equal(await store.claim(U, a.operation.id, 'w2'), null); ok('second claim of running op refused');
assert.equal(await store.settle(U, { ...c1!, fence: 99 }, 'succeeded', { output: { x: 1 } }), false); ok('stale fence rejected');
assert.equal(await store.settle(U, c1!, 'succeeded', { output: { text: 'é😀'.repeat(50000) } }), true); ok('settle with 200k-char output');
const got = await store.get(U, a.operation.id); assert.equal(got?.status, 'succeeded'); assert.equal((got?.output as any).text.length, 'é😀'.repeat(50000).length); ok('output returned whole');
assert.equal(await store.get(V, a.operation.id), null); ok('other tenant cannot read');
const ev = await store.eventsAfter(U, R, 0); assert.deepEqual(ev.map(e => e.to), ['queued', 'running', 'succeeded']); ok('events in order');

// Race: two workers claim the same op at once -> exactly one wins.
const b = await store.create(mk({ idempotencyKey: 'b' }));
const race = await Promise.all([store.claim(U, b.operation.id, 'w1'), store.claim(U, b.operation.id, 'w2')]);
assert.equal(race.filter(Boolean).length, 1); ok('claim race has one winner');

// Retry scheduling and dependency.
const p = await store.create(mk({ idempotencyKey: 'p' }));
const ch = await store.create(mk({ idempotencyKey: 'ch', parentId: p.operation.id }));
assert.equal(await store.claim(U, ch.operation.id, 'w'), null); ok('child blocked until parent succeeds');
const pc = await store.claim(U, p.operation.id, 'w'); await store.settle(U, pc!, 'retry_scheduled', { failureClass: 'transient', retryAt: new Date(Date.now() + 3_600_000) });
assert.equal(await store.claim(U, p.operation.id, 'w'), null); ok('retry not claimable before due');

// Full executor on real Postgres: 40 parallel reads + a dependent one.
const R2 = '44444444-4444-4444-4444-444444444444';
const ids: string[] = [];
for (let i = 0; i < 40; i++) ids.push((await store.create(mk({ runId: R2, idempotencyKey: `r${i}`, resourceKey: `res${i}` }))).operation.id);
const dep = await store.create(mk({ runId: R2, idempotencyKey: 'dep', parentId: ids[0] }));
let inflight = 0, max = 0;
const exec = new OperationExecutor(store, { 'plugin-read': async (op: any) => { inflight++; max = Math.max(max, inflight); await new Promise(r => setTimeout(r, 20)); inflight--; return { v: op.idempotencyKey }; } }, { workerId: 'w' });
const res: any = await exec.drive(U, R2);
assert.equal(res.succeeded.length, 41); assert.ok(max > 1); ok(`executor on real Postgres: 41 succeeded, max in flight ${max}`);
assert.equal((await store.get(U, dep.operation.id))?.status, 'succeeded'); ok('dependent ran after parent');
// Chunked content on real Postgres.
const cs = new PostgresContentStore(pool);
const big = 'é😀 line\n'.repeat(400_000);
const cid = await cs.begin(U, R);
const pieces: string[] = []; for (let i = 0; i < big.length; i += 900_000) pieces.push(big.slice(i, i + 900_000));
for (let i = pieces.length - 1; i >= 0; i--) await cs.putChunk(U, R, cid, i, pieces[i]);
await cs.putChunk(U, R, cid, 0, pieces[0]); ok('chunks stored out of order; a repeat is harmless');
await assert.rejects(cs.putChunk(U, R, cid, 0, 'different')); ok('different text for a stored chunk refused');
await assert.rejects(cs.seal(U, R, cid, pieces.length, '0'.repeat(64))); ok('wrong checksum refused');
await assert.rejects(cs.seal(U, R, cid, pieces.length + 1, createHash('sha256').update(big).digest('hex'))); ok('missing chunk refused');
assert.equal((await cs.seal(U, R, cid, pieces.length, createHash('sha256').update(big).digest('hex'))).chars, big.length); ok(`sealed ${big.length} characters`);
assert.equal(await cs.read(U, R, cid), big); ok('every character read back');
assert.equal(await cs.read(V, R, cid), null); ok('other tenant reads nothing');
await cs.purgeRun(U, R); assert.equal(await cs.read(U, R, cid), null); ok('purgeRun removes a run\'s content');
console.log(`ALL ${n} CHECKS PASSED`);
