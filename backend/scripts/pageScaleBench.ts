/**
 * Local integration benchmark of the operation executor: N real HTTP page fetches against a local server whose pages answer in 80-400 ms.
 * "Serialized" reproduces the old run-wide lease (one operation at a time); "durable" is the new executor with resource-scoped coordination.
 * This measures Xroga's scheduling and persistence overhead on real sockets. It is NOT a browser, Chrome or internet benchmark.
 */
import http from 'node:http';
import { MemoryOperationStore } from '../src/browserOps/operationStore.js';
import { OperationExecutor } from '../src/browserOps/operationExecutor.js';

const OWNER = '11111111-1111-4111-8111-111111111111';
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)] ?? 0; };
const server = http.createServer((req, res) => {
  const ms = 80 + (Number(req.url?.split('/').pop()) * 37 % 320); // deterministic 80-400 ms
  setTimeout(() => res.end('x'.repeat(2000)), ms);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const port = (server.address() as { port: number }).port;

async function run(n: number, serialized: boolean) {
  const store = new MemoryOperationStore(); const runId = crypto.randomUUID();
  for (let i = 0; i < n; i++) await store.create({ ownerId: OWNER, runId, idempotencyKey: `p${i}`, kind: 'page', effect: serialized ? 'unknown' : 'pure_read', resourceKey: `page:${i}`, input: { i } });
  const lat: number[] = [];
  const ex = new OperationExecutor(store, { page: async op => { const t = performance.now(); const r = await fetch(`http://127.0.0.1:${port}/p/${(op.input as { i: number }).i}`); const b = await r.text(); lat.push(performance.now() - t); return b.length; } }, { workerId: 'bench' });
  const t0 = performance.now(); const r = await ex.drive(OWNER, runId); const wall = performance.now() - t0;
  const ops = await store.listRun(OWNER, runId); const bytes = ops.reduce((a, o) => a + (Number(o.output) || 0), 0);
  return { n, mode: serialized ? 'serialized(old lease)' : 'durable parallel', completed: r.succeeded.length, failed: r.failed.length, bytes, maxInFlight: r.maxInFlight,
    wallMs: Math.round(wall), p50: Math.round(pct(lat, 50)), p90: Math.round(pct(lat, 90)), p95: Math.round(pct(lat, 95)) };
}
const rows = [];
for (const n of [1, 5, 10, 25, 50, 100, 200]) { rows.push(await run(n, true)); rows.push(await run(n, false)); }
console.table(rows);
server.close();
