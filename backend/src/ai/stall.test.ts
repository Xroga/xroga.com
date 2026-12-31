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

test('the record of a call says whether anything ever came back and when it went quiet', async () => {
  const guard = stallGuard(new AbortController().signal, 1_000);
  assert.deepEqual(guard.receipt(), { replies: 0, firstReplyMs: null, quietMs: null, totalMs: null });
  guard.alive(); // the request is sent
  await pause(30);
  assert.equal(guard.receipt().replies, 0);
  guard.alive(); await pause(30); guard.alive(); await pause(30);
  const seen = guard.receipt();
  guard.done();
  assert.equal(seen.replies, 2);
  assert.ok(seen.firstReplyMs! >= 20 && seen.quietMs! >= 20 && seen.totalMs! >= 80);
});

test('the wait for the first piece has its own, longer limit than the gaps after it', async () => {
  const guard = stallGuard(new AbortController().signal, 40, 300);
  guard.alive(); // request sent: the provider may still be connecting
  await pause(120);
  assert.equal(guard.stalled, false, 'a slow start is not a hang');
  guard.alive(); // first piece arrives: from here a gap this long is a hang
  await pause(120);
  assert.equal(guard.stalled, true);
});

test('a request just sent, or asked again, gets the first-reply wait, not the short gap of a flowing reply', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const guard = stallGuard(new AbortController().signal, 25, 90);
  guard.waiting();
  t.mock.timers.tick(60);
  guard.alive();
  // The same step asks again: nothing of this second request has arrived yet.
  guard.waiting();
  t.mock.timers.tick(60);
  assert.equal(guard.stalled, false);
  t.mock.timers.tick(40);
  assert.equal(guard.stalled, true);
});
