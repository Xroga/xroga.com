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
