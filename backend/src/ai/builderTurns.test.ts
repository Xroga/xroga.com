import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { askedFor, joinStep, startStep, stopStep, type StepWatcher } from './builderTurns.js';
import type { TurnEvent } from './turnRelay.js';
import type { TurnStore } from './turnStore.js';

function connection() {
  const heard: unknown[] = [], closing: Array<() => void> = [];
  let open = true;
  const watcher: StepWatcher = { writing: (path) => { if (open) heard.push(path); }, result: (status, body) => { if (open) heard.push([status, body]); }, open: () => open, closed: (run) => { closing.push(run); } };
  return { watcher, heard, drop() { open = false; closing.forEach((run) => run()); } };
}
const work = askedFor({ step: 'write', request: 'a shop' });

test('a dropped connection does not end the step, and asking again gets the rest of the same one', async () => {
  const id = randomUUID(), first = connection(), again = connection(), late = connection();
  const step = startStep('ann', id, work, first.watcher)!;
  step.writing('index.html');
  first.drop();
  assert.equal(step.signal.aborted, false);
  step.writing('styles.css');
  assert.equal(await joinStep('ann', id, work, again.watcher), 'joined');
  assert.equal(startStep('ann', id, work, again.watcher), undefined, 'the same step is never started twice');
  step.writing('script.js');
  step.finish(200, { files: { a: '1' } });
  assert.deepEqual(first.heard, ['index.html']);
  assert.deepEqual(again.heard, ['index.html', 'styles.css', 'script.js', [200, { files: { a: '1' } }]]);
  assert.equal(await joinStep('ann', id, work, late.watcher), 'joined');
  assert.deepEqual(late.heard.at(-1), [200, { files: { a: '1' } }], 'a finished reply lost on the way is given again');
});

test('an id is good for one account and one piece of work, and a failure is run again instead of repeated', async () => {
  const id = randomUUID(), one = connection();
  const step = startStep('ann', id, work, one.watcher)!;
  assert.equal(await joinStep('bob', id, work, connection().watcher), 'run');
  assert.equal(await stopStep('bob', id), false);
  assert.equal(step.signal.aborted, false, 'another account cannot stop it');
  assert.equal(await joinStep('ann', id, askedFor({ step: 'write', request: 'a game' }), connection().watcher), 'changed');
  step.finish(502, { error: 'cut off' });
  assert.deepEqual(one.heard, [[502, { error: 'cut off' }]]);
  assert.equal(await joinStep('ann', id, work, connection().watcher), 'run');
});

test('Stop ends the model work, also when it arrives before the step does', async () => {
  const id = randomUUID(), soon = randomUUID();
  const step = startStep('ann', id, work, connection().watcher)!;
  assert.equal(await stopStep('ann', id), true);
  assert.equal(step.signal.aborted, true);
  await stopStep('ann', soon);
  assert.equal(startStep('ann', soon, work, connection().watcher)!.signal.aborted, true);
});

test('a reconnect that reaches another server follows the step there, and other work is still refused', async (t) => {
  const id = randomUUID(), seen = connection();
  // The looks at the store do not keep a process alive by themselves.
  const awake = setInterval(() => {}, 1_000);
  t.after(() => clearInterval(awake));
  const events: TurnEvent[] = [{ event: 'progress', data: { activityId: '\u0000asked', asked: work } }, { event: 'progress', data: { activityId: 'a.js', writing: 'a.js' } }];
  const asked: string[] = [];
  let reads = 0;
  const store: TurnStore = {
    beat: async () => false, stop: async (turn) => { asked.push(turn); return true; },
    read: async (turn) => { asked.push(turn); reads++; return { events: reads > 1 ? [...events, { event: 'result', data: { status: 200, body: { files: {} } } }] : events, finished: reads > 1, alive: true }; },
  };
  assert.equal(await joinStep('ann', id, work, seen.watcher, store), 'joined');
  assert.deepEqual(seen.heard, ['a.js', [200, { files: {} }]]);
  assert.equal(await joinStep('ann', id, askedFor({ step: 'plan', request: 'x' }), connection().watcher, store), 'changed');
  assert.equal(await stopStep('ann', id, store), true);
  assert.ok(asked.every((turn) => turn === `builder-${id}`), 'a chat answer and a step never share a name');
  assert.equal(await joinStep('ann', id, work, connection().watcher, { ...store, read: async () => { throw Object.assign(new Error('x'), { missing: true }); } }), 'run');
});

test('the same work is told by what it asks, not by the try, the attachments or the order of its fields', () => {
  assert.equal(askedFor({ request: 'a shop', step: 'write', attempt: '1', attachments: [{ url: 'data:x' }], material: 'chat', files: undefined }), work);
  assert.notEqual(askedFor({ step: 'write', request: 'a shop', files: { a: '1' } }), work);
});
