import assert from 'node:assert/strict';
import test from 'node:test';
import { stallGuard } from './stall.js';

test('a reply that only trickles is given up on, though it is never silent', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const guard = stallGuard(new AbortController().signal);
  guard.alive(0);
  // Six tokens a second for half an hour is what was measured: about 13 characters a second, a piece every few seconds.
  for (let at = 0; at < 40 && !guard.stalled; at += 1) { t.mock.timers.tick(5_000); guard.alive(65); }
  assert.equal(guard.stalled, true);
  assert.equal(guard.signal.aborted, true);
  guard.done();
});

test('a long reply that keeps arriving at a normal pace is never cut', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const guard = stallGuard(new AbortController().signal);
  guard.alive(0);
  for (let at = 0; at < 360; at += 1) { t.mock.timers.tick(5_000); guard.alive(500); }
  assert.equal(guard.stalled, false);
  guard.done();
});

test('a caller that does not count characters keeps the silence rule only', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const guard = stallGuard(new AbortController().signal);
  for (let at = 0; at < 100; at += 1) { t.mock.timers.tick(5_000); guard.alive(); }
  assert.equal(guard.stalled, false);
  guard.done();
});
