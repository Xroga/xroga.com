import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createTenantContext } from '../security/tenantContext.js';
import userMemoryRouter from './userMemory.js';
import workLeasesRouter from './workLeases.js';

type Seen = { method: string; path: string; query: URLSearchParams; body: unknown };

test('memory and work-lease routes name only the verified person in every database request', async () => {
  const prior = [process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY], realFetch = globalThis.fetch;
  // The admin client keeps the first URL it was built with; this file builds it first.
  process.env.SUPABASE_URL = 'http://127.0.0.1:49331'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-only';
  const owner = randomUUID(), foreign = randomUUID(), seen: Seen[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== process.env.SUPABASE_URL) return realFetch(input, init);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    seen.push({ method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, body });
    if (url.pathname === '/rest/v1/rpc/xroga_take_work_lease') return Response.json([{ holder: body.p_holder, label: body.p_label }]);
    if (url.pathname === '/rest/v1/user_memory_settings' && (init?.method ?? 'GET') === 'GET') return Response.json(null);
    if (init?.method === 'POST') return Response.json({ id: randomUUID(), ...body }, { status: 201 });
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    if (init?.method === 'PATCH') return Response.json({ id: randomUUID(), ...body });
    return Response.json([]);
  };
  let signedIn = true;
  const app = express(); app.use(express.json());
  app.use((req: AuthRequest, _res, next) => { if (signedIn) req.tenantContext = createTenantContext({ userId: owner, via: 'local_jwt' }); next(); });
  app.use('/memory', userMemoryRouter); app.use('/work', workLeasesRouter);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (method: string, path: string, body?: unknown) => realFetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  try {
    const note = randomUUID(), holder = 'device-holder-1';
    assert.equal((await call('GET', '/memory')).status, 200);
    assert.equal((await call('POST', '/memory', { text: 'I like short answers' })).status, 201);
    assert.equal((await call('PATCH', `/memory/${note}`, { importance: 3 })).status, 200);
    assert.equal((await call('DELETE', `/memory/${note}`)).status, 204);
    assert.equal((await call('DELETE', '/memory')).status, 204);
    assert.equal((await call('PUT', '/memory/settings', { enabled: false })).status, 200);
    assert.equal((await call('POST', '/work/take', { resource: 'project/a', holder })).status, 200);
    assert.equal((await call('POST', '/work/release', { resource: 'project/a', holder })).status, 204);
    assert.equal((await call('GET', '/work')).status, 200);

    // Every request the routes sent names the verified person, and never anyone else.
    assert.ok(seen.length >= 11, `expected the routes to reach storage, saw ${seen.length}`);
    for (const request of seen) {
      const written = (request.body ?? {}) as Record<string, unknown>;
      const named = request.query.get('user_id') === `eq.${owner}` || written.user_id === owner || written.p_user === owner;
      assert.ok(named, `${request.method} ${request.path} does not name the verified person`);
      assert.ok(!JSON.stringify([...request.query.values(), written]).includes(foreign), `${request.method} ${request.path} named another person`);
    }

    // A body cannot name another person: strict schemas refuse the extra field and nothing reaches storage.
    const before = seen.length;
    assert.equal((await call('POST', '/memory', { text: 'x', user_id: foreign })).status, 400);
    assert.equal((await call('PATCH', `/memory/${note}`, { text: 'x', user_id: foreign })).status, 400);
    assert.equal((await call('PUT', '/memory/settings', { enabled: true, user_id: foreign })).status, 400);
    const lease = await call('POST', '/work/take', { resource: 'project/a', holder, user_id: foreign, p_user: foreign });
    assert.equal(lease.status, 200);
    assert.equal(seen.slice(before).length, 1);
    assert.equal((seen.at(-1)!.body as Record<string, unknown>).p_user, owner);

    // Without a verified identity nothing is read or written.
    signedIn = false; const quiet = seen.length;
    for (const [method, path] of [['GET', '/memory'], ['DELETE', '/memory'], ['GET', '/work'], ['POST', '/work/release']] as const) {
      assert.equal((await call(method, path, method === 'POST' ? { resource: 'project/a', holder } : undefined)).status, 401);
    }
    assert.equal(seen.length, quiet);
  } finally {
    server.close(); globalThis.fetch = realFetch;
    ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].forEach((key, index) => { if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index]; });
  }
});
