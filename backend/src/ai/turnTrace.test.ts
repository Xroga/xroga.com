import assert from 'node:assert/strict';
import test from 'node:test';
import { createTurnTrace, traceMark } from './turnTrace.js';

test('two turns at once each keep their own marks, and a mark outside a turn is ignored', async () => {
  let clock = 0;
  const one = createTurnTrace('turn-one', () => clock), two = createTurnTrace('turn-two', () => clock);
  const wait = () => new Promise((next) => setImmediate(next));
  traceMark('model_sent');
  await Promise.all([
    one.run(async () => { clock = 5; traceMark('model_sent'); await wait(); clock = 20; traceMark('model_headers'); }),
    two.run(async () => { traceMark('model_queued'); await wait(); }),
  ]);
  assert.deepEqual(one.receipt(), { id: 'turn-one', spans: [{ name: 'model_sent', at: 5 }, { name: 'model_headers', at: 20 }] });
  assert.deepEqual(two.receipt().spans.map((span) => span.name), ['model_queued']);
});

test('the log line never holds the turn id, which opens the shared answer', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const logged = createTurnTrace(id).logged();
  assert.match(logged.turn!, /^[0-9a-f]{12}$/);
  assert.ok(!JSON.stringify(logged).includes(id));
  assert.equal(createTurnTrace(id).logged().turn, logged.turn);
});

test('a very long turn keeps a bounded trace and still records its end', () => {
  const trace = createTurnTrace(undefined);
  for (let i = 0; i < 500; i++) trace.mark('model_sent');
  trace.mark('result');
  assert.equal(trace.receipt().spans.length, 61);
  assert.equal(trace.receipt().spans.at(-1)!.name, 'result');
});