import { interpretBeat } from './subAgentService.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePlan, summarize } from './subAgentService.js';
import { buildTaskGraph } from './taskGraph.js';

test('the planner reply becomes specs with safe unique ids and only real dependencies', () => {
  const specs = parsePlan(JSON.stringify({ tasks: [
    { id: 'Market Size!', title: 'Size', prompt: 'Find the market size' },
    { id: 'Players', prompt: 'List the main players', dependsOn: ['Market Size!', 'ghost', 'Players'] },
    { id: 'Market Size!', prompt: 'duplicate id is ignored' },
    { id: 'empty', prompt: '   ' },
  ] }));
  assert.equal(specs.length, 2);
  assert.match(specs[0]!.id, /^sa1-market-size-$/);
  assert.deepEqual(specs[1]!.dependsOn, [specs[0]!.id]);
});

test('a reply wrapped in text still parses, and garbage gives no plan', () => {
  assert.equal(parsePlan('Here you go: {"tasks":[{"id":"a","prompt":"do a"}]} thanks').length, 1);
  assert.deepEqual(parsePlan('no json here'), []);
  assert.deepEqual(parsePlan('{"tasks":"nope"}'), []);
});

test('the summary reports the answer only when the join succeeded', () => {
  const g = buildTaskGraph('r', [{ id: 'root', title: 'root' }, { id: 'join', title: 'join', dependsOn: ['root'] }]);
  assert.equal(summarize(g).status, 'incomplete');
  g.tasks[0]!.state = 'succeeded'; g.tasks[1]!.state = 'succeeded'; g.tasks[1]!.evidence.push({ kind: 'result', detail: 'final' });
  const done = summarize(g);
  assert.equal(done.status, 'succeeded');
  assert.equal(done.answer, 'final');
});

test('a beat before the run row exists keeps the run going; only an existing row held by someone else fences it', () => {
  assert.deepEqual(interpretBeat([]), { held: true, generation: 0 });
  assert.deepEqual(interpretBeat(null), { held: true, generation: 0 });
  assert.deepEqual(interpretBeat([{ held: true, cancel_generation: 2 }]), { held: true, generation: 2 });
  assert.deepEqual(interpretBeat([{ held: false, cancel_generation: 1 }]), { held: false, generation: 1 });
});
