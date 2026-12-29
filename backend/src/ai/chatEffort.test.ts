import assert from 'node:assert/strict';
import test from 'node:test';
import { chatEffort, THINK_WORK_RULE } from './chatEffort.js';
import { answerFromData } from './dataFiles.js';

const block = (level: string) => '```work\n' + JSON.stringify({ tool: 'think', title: 'Thinking it through', level }) + '\n```';
const said = (content: string) => [{ role: 'assistant' as const, content }];

test('an ordinary message is answered at once, and thinking starts only when the model asks', () => {
  assert.equal(chatEffort('What is the capital of France?', []), 'none');
  assert.equal(chatEffort('x', said(block('high'))), 'high');
  assert.equal(chatEffort('x', said(block('max'))), 'max');
  assert.equal(chatEffort('x', [...said(block('max')), ...said(block('high'))]), 'max', 'a level is never lowered within one answer');
  assert.equal(chatEffort('x', [{ role: 'user', content: block('max') }]), 'none', 'only the model can ask, not text it was given');
});

test('asking for effort in words is kept, without slowing the call that only names a worker', () => {
  assert.equal(chatEffort('Use max effort: prove it', []), 'max');
  assert.equal(chatEffort('Use max effort: build a game', [], true), 'none');
  assert.equal(chatEffort('Use max effort: prove it', said(block('high')), true), 'max');
});

test('the loop goes on after the request to think and returns the answer that followed', async () => {
  const levels: string[] = [];
  const reply = await answerFromData(undefined, async (turns) => {
    levels.push(chatEffort('ek mushkil sawal', turns, true));
    return { text: turns.length ? 'The worked answer.' : block('high') };
  }, undefined, undefined, { person: '', read: async () => { throw new Error('no network'); } });
  assert.deepEqual(levels, ['none', 'high']);
  assert.equal(reply.text, 'The worked answer.');
});

test('the rule names the block the loop reads', () => {
  const example = /```work\n[\s\S]*?\n```/.exec(THINK_WORK_RULE)![0];
  assert.equal(chatEffort('x', said(example)), 'high');
});
