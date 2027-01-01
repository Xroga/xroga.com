import assert from 'node:assert/strict';
import test from 'node:test';
import * as devices from './computerDevices.js';
import { memoryDeviceStore } from './computerDevices.testsupport.js';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const step = { tool: 'run', args: { command: 'whoami' }, approved: true };
const START = 1_000_000_000;

async function setup() {
  let clock = START;
  const store = memoryDeviceStore(() => clock);
  const pc = await devices.addDevice(store, ALICE, 'Home PC', 'Windows');
  await devices.poll(store, pc.token, clock);
  return { store, pc, at: () => clock, pass: (ms: number) => { clock += ms; } };
}

test('a step goes to the computer once and its answer comes back once', async () => {
  const { store, pc, at } = await setup();
  const id = await devices.sendJob(store, ALICE, pc.id, step, at());
  const { job } = await devices.poll(store, pc.token, at());
  assert.deepEqual(job, { id, tool: 'run', args: { command: 'whoami' }, approved: false }, 'saying approved in the request does not approve it');
  await devices.finishJob(store, pc.token, id, { ok: true, result: 'me' }, at());
  assert.deepEqual(await devices.readJob(store, ALICE, id, at()), { status: 'done', result: { ok: true, result: 'me' } });
  assert.equal(store.jobs[0]!.args, null);
  assert.equal(store.jobs[0]!.result, null, 'what came back is not kept after delivery');
  assert.deepEqual(await devices.poll(store, pc.token, at()), {});
});

test('another person cannot see, use or remove the computer or read its steps', async () => {
  const { store, pc, at } = await setup();
  const id = await devices.sendJob(store, ALICE, pc.id, step, at());
  assert.deepEqual(await devices.listDevices(store, BOB, at()), []);
  await assert.rejects(devices.sendJob(store, BOB, pc.id, step, at()), { status: 404 });
  await assert.rejects(devices.removeDevice(store, BOB, pc.id), { status: 404 });
  await assert.rejects(devices.readJob(store, BOB, id, at()), { status: 404 });
});

test('a removed computer is refused and what was waiting is dropped', async () => {
  const { store, pc, at } = await setup();
  await devices.sendJob(store, ALICE, pc.id, step, at());
  await devices.removeDevice(store, ALICE, pc.id);
  await assert.rejects(devices.poll(store, pc.token, at()), { status: 401 });
  assert.equal(store.jobs[0]!.status, 'cancelled');
  await assert.rejects(devices.poll(store, `xrc_${'a'.repeat(43)}`, at()), { status: 401 });
});

test('adding the same name again replaces the old key', async () => {
  const { store, pc, at } = await setup();
  const again = await devices.addDevice(store, ALICE, 'home pc', 'Windows');
  await assert.rejects(devices.poll(store, pc.token, at()), { status: 401 });
  assert.deepEqual(await devices.poll(store, again.token, at()), {});
  assert.equal((await devices.listDevices(store, ALICE, at())).length, 1);
});

test('an offline computer is said to be offline, and old work is not done later', async () => {
  const { store, pc, at, pass } = await setup();
  const id = await devices.sendJob(store, ALICE, pc.id, step, at());
  pass(devices.QUEUE_MS + 1);
  await assert.rejects(devices.sendJob(store, ALICE, pc.id, step, at()), { status: 409 });
  assert.deepEqual(await devices.poll(store, pc.token, at()), {}, 'a computer that wakes late does not run it');
  assert.equal((await devices.readJob(store, ALICE, id, at())).status, 'failed');
});

test('a step cut off by a restart is reported as unknown, never sent twice', async () => {
  const { store, pc, at } = await setup();
  const id = await devices.sendJob(store, ALICE, pc.id, step, at());
  await devices.poll(store, pc.token, at());
  assert.deepEqual(await devices.poll(store, pc.token, at()), {});
  const read = await devices.readJob(store, ALICE, id, at());
  assert.equal(read.status, 'failed');
  assert.match((read as { result: { error: string } }).result.error, /may or may not have happened/);
});

test('a cancelled step is not picked up', async () => {
  const { store, pc, at } = await setup();
  const id = await devices.sendJob(store, ALICE, pc.id, step, at());
  await devices.cancelJob(store, ALICE, id);
  assert.deepEqual(await devices.poll(store, pc.token, at()), {});
});

test('a step is approved only by allowing the one the server holds, once and in time', async () => {
  const { store, pc, at, pass } = await setup();
  const ask = async () => {
    const id = await devices.sendJob(store, ALICE, pc.id, step, at());
    await devices.poll(store, pc.token, at());
    await devices.finishJob(store, pc.token, id, { ok: false, needsApproval: true }, at());
    await devices.readJob(store, ALICE, id, at());
    return id;
  };
  const first = await ask();
  await assert.rejects(devices.approveJob(store, BOB, first, at()), { status: 404 });
  const allowed = await devices.approveJob(store, ALICE, first, at());
  assert.deepEqual((await devices.poll(store, pc.token, at())).job, { id: allowed, tool: 'run', args: { command: 'whoami' }, approved: true });
  await assert.rejects(devices.approveJob(store, ALICE, first, at()), { status: 409 }, 'one Allow runs it once');
  await devices.finishJob(store, pc.token, allowed, { ok: true }, at());
  await assert.rejects(devices.approveJob(store, ALICE, allowed, at()), { status: 409 }, 'a step that ran is not run again');
  const late = await ask();
  pass(devices.APPROVAL_MS + 1);
  await devices.poll(store, pc.token, at());
  await assert.rejects(devices.approveJob(store, ALICE, late, at()), { status: 409 });
});

test('a step for a computer that fell asleep is said to be waiting for it, and one never picked up can be sent again', async () => {
  const { store, pc, at, pass } = await setup();
  const id = await devices.sendJob(store, ALICE, pc.id, step, at());
  assert.deepEqual(await devices.readJob(store, ALICE, id, at()), { status: 'queued' });
  pass(devices.ONLINE_MS);
  assert.deepEqual(await devices.readJob(store, ALICE, id, at()), { status: 'queued', away: true });
  pass(devices.QUEUE_MS);
  const gone = await devices.readJob(store, ALICE, id, at());
  assert.equal(gone.status, 'failed');
  assert.equal((gone.result as { notStarted?: boolean }).notStarted, true);
});
