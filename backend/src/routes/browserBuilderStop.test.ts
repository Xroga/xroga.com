import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { mock } from 'node:test';
import express from 'express';

const user = '11111111-1111-4111-8111-111111111111';
let asked = '';
let begun: () => void = () => {};
const real = async (path: string) => ({ ...(await import(path)) });
const auth = await real('../middleware/auth.js');
mock.module('../middleware/auth.js', { namedExports: { ...auth, authMiddleware: (req: { userId?: string; tenantContext?: unknown }, _res: unknown, next: () => void) => { req.userId = user; req.tenantContext = { userId: user }; next(); } } });
const tenant = await real('../security/tenantContext.js');
mock.module('../security/tenantContext.js', { namedExports: { ...tenant, requireTenantContext: (value: unknown) => value } });
const memory = await real('../ai/userMemoryStore.js');
mock.module('../ai/userMemoryStore.js', { namedExports: { ...memory, loadMemoryBlock: async () => '' } });
const billing = await real('../ai/quota.js');
mock.module('../ai/quota.js', { namedExports: { ...billing, assertCanUseModel: async () => undefined } });
const dispatch = await real('../ai/tenantModelDispatch.js');
// A model that never answers and ends only when it is told to stop.
mock.module('../ai/tenantModelDispatch.js', { namedExports: { ...dispatch, withTenantModelReservation: (input: { payload: unknown; raced: AbortSignal }) => new Promise((_resolve, reject) => {
  asked = JSON.stringify(input.payload);
  input.raced.addEventListener('abort', () => reject(input.raced.reason), { once: true });
  begun();
}) } });

test('Stop closes the request at once, and every attached document had reached the model', async () => {
  const { default: router } = await import('./browserBuilder.js');
  const app = express(); app.use(express.json({ limit: '5mb' })); app.use(router);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const attempt = '10000000-0000-4000-8000-000000000001';
  try {
    const started = new Promise<void>((resolve) => { begun = resolve; });
    const attachments = Array.from({ length: 12 }, (_, index) => ({ name: `note${index}.txt`, mimeType: 'text/plain', url: `data:text/plain;base64,${Buffer.from(`${index === 0 ? 'x'.repeat(150_000) : ''} fact number ${index} ends here`).toString('base64')}` }));
    const step = post('/step', { step: 'plan', attempt, request: 'Build a page from these notes', attachments });
    await Promise.race([started, step.then(async (early) => { throw new Error(`answered early: ${early.status} ${await early.text()}`); })]);
    for (let index = 0; index < 12; index += 1) assert.match(asked, new RegExp(`fact number ${index} ends here`));
    assert.deepEqual(await (await post('/cancel', { attempt })).json(), { stopped: true });
    const ended = await Promise.race([step, new Promise<undefined>((resolve) => { setTimeout(() => resolve(undefined), 5_000).unref(); })]);
    assert.equal(ended?.status, 499);
  } finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
});
