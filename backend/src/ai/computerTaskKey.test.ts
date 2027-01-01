import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import * as devices from './computerDevices.js';
import { memoryDeviceStore } from './computerDevices.testsupport.js';
import { taskKeyOr } from '../routes/computerDevices.js';
import { requireTenantContext } from '../security/tenantContext.js';
import type { AuthRequest } from '../middleware/auth.js';

const ALICE = '11111111-1111-4111-8111-111111111111';
const DAY = 24 * 60 * 60_000;
const START = 1_000_000_000_000;

async function setup() {
  let clock = START;
  const store = memoryDeviceStore(() => clock);
  const key = await devices.addTaskKey(store, ALICE, 'This PC', 'Windows', clock);
  return { store, key, at: () => clock, pass: (ms: number) => { clock += ms; } };
}

test('the task key names its owner, renews itself by being used and lapses when left unused', async () => {
  const { store, key, at, pass } = await setup();
  assert.match(key.token, devices.TASK_TOKEN_SHAPE);
  for (let month = 0; month < 3; month += 1) { pass(29 * DAY); assert.equal((await devices.taskOwner(store, key.token, at())).userId, ALICE); }
  pass(31 * DAY);
  await assert.rejects(devices.taskOwner(store, key.token, at()), { status: 401 });
});

test('removing it from the computer list ends it', async () => {
  const { store, key, at } = await setup();
  const [listed] = await devices.listDevices(store, ALICE, at());
  assert.equal(listed!.name, 'Background tasks: This PC');
  assert.equal(listed!.online, false, 'it is never offered as a computer to send steps to');
  await assert.rejects(devices.sendJob(store, ALICE, key.id, { tool: 'run', args: {} }, at()), { status: 409 });
  await devices.removeDevice(store, ALICE, key.id);
  await assert.rejects(devices.taskOwner(store, key.token, at()), { status: 401 });
});

test('a task key cannot take computer steps and a computer key cannot spend as a task', async () => {
  const { store, key, at } = await setup();
  const remote = await devices.addDevice(store, ALICE, 'Server', 'Linux');
  await assert.rejects(devices.poll(store, key.token, at()), { status: 401 });
  await assert.rejects(devices.taskOwner(store, remote.token, at()), { status: 401 });
});

test('the step route takes a task key in place of a sign-in, with the owner from the stored record', async () => {
  const { store, key } = await setup();
  let signedIn = 0;
  const app = express();
  app.post('/step', taskKeyOr((_req, res) => { signedIn += 1; res.status(418).end(); }, () => store, () => START),
    (req: AuthRequest, res) => { res.json({ userId: requireTenantContext(req.tenantContext).userId }); });
  const server = app.listen(0);
  try {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/step`;
    const ask = (bearer: string) => fetch(url, { method: 'POST', headers: { authorization: `Bearer ${bearer}` } });
    assert.deepEqual(await (await ask(key.token)).json(), { userId: ALICE });
    assert.equal((await ask(`xrt_${'a'.repeat(43)}`)).status, 401);
    assert.equal(signedIn, 0);
    assert.equal((await ask('an-ordinary-sign-in')).status, 418);
    assert.equal(signedIn, 1);
  } finally { server.close(); }
});
