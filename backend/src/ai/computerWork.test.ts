import assert from 'node:assert/strict';
import test from 'node:test';
import { askCalculating, readCalculation } from './computerWork.js';
import { computerStepMessages, readComputerStep, NO_COMPUTER } from './computerStep.js';

const loan = '{"say":"Working it out","tool":"calculate","args":{"jobs":[{"tool":"split_bill","items":[{"what":"dinner","amount":100}],"people":["a","b","c"]}]}}';
const replies = (...texts: string[]) => {
  const asked: Array<{ key: string; turns: number; last: string }> = [];
  return { asked, ask: async (turn: Array<{ content: unknown }>, key: string) => { asked.push({ key, turns: turn.length, last: String(turn.at(-1)!.content) }); return { text: texts[asked.length - 1] ?? texts.at(-1)!, finishReason: 'stop' }; } };
};

test('a step that asks for figures gets them and then acts', async () => {
  const model = replies(loan, '{"done":"Each pays 33.33","status":"complete"}');
  const { result, messages } = await askCalculating([{ role: 'user', content: 'share the bill' }], 'k', model.ask, { person: 'share the bill' });
  assert.equal(readComputerStep(result.text) && 'done' in readComputerStep(result.text)!, true);
  assert.deepEqual(model.asked.map((one) => one.key), ['k', 'k:work1']);
  assert.match(model.asked[1]!.last, /33\.3[34]/);
  assert.equal(messages.length, 3);
});

test('ordinary actions are left alone, and calculating cannot go on for ever', async () => {
  for (const text of ['{"tool":"list","args":{"path":"~"}}', '{"done":"I used \\"tool\\":\\"calculate\\" once","status":"complete"}', '{"tool":"calculate","args":{}}', 'plain answer', '{"tool":"calculate", broken'])
    assert.equal(readCalculation(text), undefined, text);
  const model = replies(loan);
  const { result } = await askCalculating([{ role: 'user', content: 'x' }], 'k', model.ask, { person: 'x' });
  assert.equal(model.asked.length, 3, 'the same work again is a loop');
  assert.match(model.asked[2]!.last, /Do not calculate again/);
  assert.equal(readComputerStep(result.text), undefined);
});

test('a job that fails and a tool-call written in markup are both handled', async () => {
  const markup = '<｜DSML｜ invoke name="calculate"><｜DSML｜ parameter name="jobs" string="false">[{"tool":"no_such_job"}]</｜DSML｜ parameter></｜DSML｜ invoke>';
  const model = replies(markup, '{"done":"ok","status":"partial"}');
  await askCalculating([{ role: 'user', content: 'x' }], 'k', model.ask, { person: 'x' });
  assert.match(model.asked[1]!.last, /This failed/);
});

test('both agents are told of the tool, without the long list of what each job takes', () => {
  for (const computer of ['Windows 11', NO_COMPUTER]) {
    const system = String(computerStepMessages({ attempt: '00000000-0000-4000-8000-000000000000', request: 'fix my PC', computer, earlier: [], turns: [] })[0]!.content);
    assert.match(system, /calculate \{jobs\}[\s\S]*split_bill/);
    assert.doesNotMatch(system, /items:\[\{what/);
  }
});

test('a step that asks to think is asked again with thinking on, for that step only', async () => {
  const levels: string[] = [];
  const ask = async (_turn: unknown, _key: string, level: string) => { levels.push(level); return { text: levels.length === 1 ? '{"say":"x","tool":"calculate","args":{"jobs":[{"tool":"think","level":"max"}]}}' : '{"done":"ok"}', finishReason: 'stop' }; };
  const { result } = await askCalculating([{ role: 'user', content: 'x' }], 'k', ask, { person: 'x' });
  assert.equal(result.text, '{"done":"ok"}');
  assert.deepEqual(levels, ['none', 'max']);
  levels.length = 1; levels[0] = 'earlier';
  await askCalculating([{ role: 'user', content: 'y' }], 'k', ask, { person: 'y' });
  assert.equal(levels[1], 'none');
});
