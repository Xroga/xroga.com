import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createTenantContext } from '../security/tenantContext.js';
import { Workforce } from '../services/workforce/service.js';
import { MemoryStore } from '../services/workforce/store.js';
import { memoryTeams, noApps, simulatedModel } from '../services/workforce/testing.js';
import { createWorkforceRouter } from './workforce.js';

test('the routes need a verified session, check their input and never take the actor from the request', async () => {
  const service = new Workforce({ store: new MemoryStore(), model: simulatedModel, apps: noApps, people: memoryTeams() });
  const app = express();
  app.use(express.json());
  app.use((req: AuthRequest, _res, next) => {
    const who = req.get('x-test-user');
    if (who) req.tenantContext = createTenantContext({ userId: who, via: 'persisted_owner' });
    next();
  });
  app.use(createWorkforceRouter(() => service));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const owner = '11111111-1111-4111-8111-111111111111', other = '33333333-3333-4333-8333-333333333333';
  const call = async (method: string, path: string, user?: string, body?: unknown) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(user ? { 'x-test-user': user } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: (await response.json()) as Record<string, any> };
  };
  try {
    assert.equal((await call('get', '/'.toUpperCase())).status, 401);
    assert.equal((await call('POST', '/companies', undefined, { name: 'Acme' })).status, 401);
    const company = (await call('POST', '/companies', owner, { name: 'Acme', owner_id: other })).body;
    assert.equal(company.owner_id, owner);
    assert.equal((await call('POST', `/c/${company.id}/hire`, owner, { templateIds: [] })).status, 400);
    assert.equal((await call('POST', '/c/not-a-uuid/hire', owner, { templateIds: ['seo'] })).status, 400);
    assert.equal((await call('POST', `/c/${company.id}/hire`, other, { templateIds: ['seo'] })).status, 404);
    const [seo] = (await call('POST', `/c/${company.id}/hire`, owner, { templateIds: ['seo'] })).body as unknown as Array<{ id: string }>;
    assert.equal((await call('PATCH', `/c/${company.id}/employees/${seo!.id}`, owner, { company_id: other })).status, 400, 'unknown fields are refused');
    assert.equal((await call('PATCH', `/c/${company.id}/employees/${seo!.id}`, owner, { level: 'root' })).status, 400);
    assert.equal((await call('GET', `/?company=${company.id}`, other)).body.company, null);
    assert.equal((await call('GET', '/marketplace')).status, 200);
    assert.equal((await call('GET', `/c/${company.id}/accounts?q=ab`, owner)).status, 400, 'a search needs three letters');
    assert.equal((await call('GET', `/c/${company.id}/accounts?q=abcd`, other)).status, 404);
    assert.equal((await call('POST', `/c/${company.id}/accounts`, owner, { userId: 'me', role: 'member' })).status, 400);
    assert.equal((await call('POST', `/c/${company.id}/accounts`, owner, { userId: other, role: 'owner' })).status, 400);
    assert.equal((await call('POST', `/invitations/${company.id}`, other, { accept: true })).status, 404);
  } finally {
    server.close();
  }
});
