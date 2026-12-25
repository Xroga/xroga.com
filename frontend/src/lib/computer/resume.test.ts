import assert from 'node:assert/strict';
import test from 'node:test';
import { CARRY_ON, claimCarryOn, interruptedTask, keepTask, pauseTask, savedTask, setCheckpointOwner } from './checkpoint';

const data = new Map<string, string>();
const store = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
const task = { request: 'make the drive', turns: [{ tool: 'run', args: {}, result: 'ok' }] };

test('only a task cut off while running starts again by itself', () => {
  setCheckpointOwner('a:chat1', store);
  keepTask(task);
  assert.equal(interruptedTask(), 'make the drive');
  pauseTask();
  assert.equal(interruptedTask(), undefined, 'one that ended with a message waits for the person');
  assert.ok(savedTask('continue'), 'and can still be continued');
  keepTask(task);
  setCheckpointOwner('a:chat2', store);
  assert.equal(interruptedTask(), undefined, 'another chat does not pick it up');
});

test('a task keeps one run id through an interruption and a continue', () => {
  setCheckpointOwner('a:chat3', store);
  keepTask({ ...task, runId: 'run-1' });
  assert.equal(savedTask('make the drive')?.runId, 'run-1');
  assert.equal(savedTask('continue')?.runId, 'run-1', 'the same task, not a new one');
  pauseTask();
  assert.equal(savedTask('Continue where you stopped')?.runId, 'run-1', 'pausing does not change it');
});

test('a cut-off task is taken by one tab only, and tried again later when it gets no further', () => {
  setCheckpointOwner('a:chat4', store);
  assert.equal(claimCarryOn(0), false, 'nothing to carry on');
  keepTask({ ...task, runId: 'run-2', live: 1 });
  assert.equal(claimCarryOn(1_000), true);
  assert.equal(claimCarryOn(1_050), false, 'the second open tab leaves it alone');
  assert.equal(claimCarryOn(17_000), true, 'cut off again at the same place: tried again');
  assert.equal(claimCarryOn(33_000), false, 'each time a little later');
  assert.equal(claimCarryOn(48_000), true);
  keepTask({ ...task, runId: 'run-2', live: 2 });
  assert.equal(claimCarryOn(48_100), true, 'it got further, so it is taken up at once');
  assert.ok(savedTask(CARRY_ON));
  pauseTask();
  assert.equal(claimCarryOn(9_000_000), false, 'one the person stopped stays stopped');
});
