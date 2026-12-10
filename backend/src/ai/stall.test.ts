import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { stallGuard } from './stall.js';

test('a silent call is given up on, and one that keeps arriving is not', async () => {
  const silent = stallGuard(new AbortController().signal, 40);
  silent.alive();
  await pause(120);
  assert.equal(silent.stalled, true);
  assert.equal(silent.signal.aborted, true);

  const busy = stallGuard(new AbortController().signal, 200);
  for (let i = 0; i < 5; i += 1) { busy.alive(); await pause(60); }
  busy.done();
  await pause(250);
  assert.equal(busy.stalled, false);
});

test('the person pressing Stop still ends the call', () => {
  const stop = new AbortController();
  const guard = stallGuard(stop.signal);
  stop.abort();
  assert.equal(guard.signal.aborted, true);
  assert.equal(guard.stalled, false);
});
