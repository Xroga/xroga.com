import assert from 'node:assert/strict';
import test from 'node:test';
import { interruptedTask, keepTask, pauseTask, savedTask, setCheckpointOwner } from './checkpoint';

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
