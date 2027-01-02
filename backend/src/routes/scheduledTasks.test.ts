import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { mock, test } from 'node:test';
import express from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createTenantContext } from '../security/tenantContext.js';

const user = '11111111-1111-4111-8111-111111111111';
let asked: unknown[] = [], failure: Error | undefined;
mock.module('../services/integrations/scheduledPrompts.js', { namedExports: {
  editScheduledTask: async () => undefined, removeScheduledTasks: async () => 0, runScheduledTaskNow: async () => undefined, scheduleBoard: async () => [], setScheduledTaskPaused: async () => undefined, skipNextRun: async () => undefined,
  ScheduleRefusal: class extends Error { constructor(message: string, readonly status = 409) { super(message); } },
  handleScheduleMessage: async (context: { userId: string }, input: unknown) => {
  asked.push([context.userId, input]);
  if (failure) throw failure;
  return { reply: 'Done, it is scheduled.', tasks: [{ secret: 'not sent' }], changed: 'created' };
} } });

async function send(body: unknown, signedIn = true) {
  const { default: router } = await import('./scheduledTasks.js');
  const app = express();
  app.use(express.json(), (req: AuthRequest, _res, next) => { if (signedIn) { req.userId = user; req.tenantContext = createTenantContext({ userId: user, via: 'remote_getuser' }); } next(); }, router);
  const server = app.listen(0);
  try {
    const answer = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/scheduled-tasks/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: answer.status, body: await answer.json() as Record<string, unknown> };
  } finally { server.close(); }
}

test('a message reaches the scheduler as the signed-in person, with their time zone', async () => {
  asked = [];
  const answer = await send({ message: ' remind me at 5 ', history: ['Person: hi', 7], reader: { timeZone: 'Asia/Karachi' }, userId: 'someone-else' });
  assert.deepEqual(answer, { status: 200, body: { reply: 'Done, it is scheduled.', changed: 'created' } });
  assert.deepEqual(asked, [[user, { message: 'remind me at 5', history: ['Person: hi'], timeZone: 'Asia/Karachi' }]]);
});

test('nothing is scheduled for a guest or an empty message', async () => {
  asked = [];
  assert.equal((await send({ message: 'remind me' }, false)).status, 401);
  assert.equal((await send({ message: ' ' })).status, 400);
  assert.deepEqual(asked, []);
});

test('a plan without actions is told apart from a failure', async () => {
  failure = Object.assign(new Error('x'), { code: 'OUT_OF_TOKENS' });
  assert.equal((await send({ message: 'remind me' })).status, 402);
  failure = new Error('database down');
  assert.equal((await send({ message: 'remind me' })).status, 503);
  failure = undefined;
});

test('the address the website calls is served by the API', () => {
  const website = readFileSync(new URL('../../../frontend/src/lib/scheduledTaskAnswer.ts', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.match(website, /'\/api\/phase1\/scheduled-tasks\/chat'/);
  assert.match(server, /'\/api\/phase1',[^;]*scheduledTasksRouter/);
});

test('the Schedules page endpoints need a signed-in person and a real task id', async () => {
  const { default: router } = await import('./scheduledTasks.js');
  const call = async (signedIn: boolean, method: string, path: string, body?: unknown) => {
    const app = express();
    app.use(express.json(), (req: AuthRequest, _res, next) => { if (signedIn) { req.userId = user; req.tenantContext = createTenantContext({ userId: user, via: 'remote_getuser' }); } next(); }, router);
    const server = app.listen(0);
    try {
      return (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).status;
    } finally { server.close(); }
  };
  const task = '/scheduled-tasks/33333333-3333-4333-8333-333333333333';
  assert.equal(await call(false, 'GET', '/scheduled-tasks'), 401);
  assert.equal(await call(false, 'DELETE', task), 401);
  assert.equal(await call(true, 'GET', '/scheduled-tasks'), 200);
  assert.equal(await call(true, 'PATCH', '/scheduled-tasks/not-an-id', { paused: true }), 404);
  assert.equal(await call(true, 'PATCH', task, {}), 400);
  assert.equal(await call(true, 'PATCH', task, { enabled: true, user_id: 'someone' }), 400);
  assert.equal(await call(true, 'PATCH', task, { paused: true }), 200);
  assert.equal(await call(true, 'DELETE', task), 404);
});
