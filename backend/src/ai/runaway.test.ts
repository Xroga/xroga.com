import assert from 'node:assert/strict';
import test from 'node:test';
import { isRunaway, repeatsItself, runawayGuard } from './runaway.js';

test('a reply that says one piece over and over is ended early, and long real work never is', () => {
  const start = '{"tool":"run","args":{"command":"', piece = 'Get-Content script.js | Select-Object -First 20; ';
  const guard = runawayGuard();
  let text = start, ended = 0;
  try { while (text.length < 1_156_549) { text += piece; guard(text); } } catch (error) { assert.ok(isRunaway(error)); ended = text.length; }
  assert.ok(ended > 12_000 && ended < 20_000, `ended at ${ended}`);
  assert.ok(repeatsItself(`${start}${'a'.repeat(12_000)}`));
  // A long mesh, a table of data and code are regular, not the same.
  const mesh = Array.from({ length: 6_000 }, (_, at) => `[${Math.sin(at).toFixed(3)},${Math.cos(at * 1.7).toFixed(3)},0.0]`).join(',');
  const rows = Array.from({ length: 3_000 }, (_, at) => `<tr><td>${at}</td><td>open</td></tr>`).join('\n');
  for (const work of [mesh, rows, `${'0, '.repeat(2_000)}done`]) {
    const watch = runawayGuard();
    for (let at = 500; at <= work.length; at += 500) watch(work.slice(0, at));
  }
});
