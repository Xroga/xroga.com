import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTask, type Reply } from './agent';
import { unchanged, unproven, unsettled } from './proof';

const turn = (tool: string, result = '{"ok":true}', args: Record<string, unknown> = {}) => ({ tool, args, result });

test('a path in the answer that no successful step touched is not proven', () => {
  const turns = [turn('write', '{"path":"C:\\\\Users\\\\a\\\\Desktop\\\\plan.md"}', { path: '~/Desktop/plan.md' }), turn('write', 'Failed: denied', { path: '~/Desktop/lost.md' })];
  assert.deepEqual(unproven('Saved to C:\\Users\\a\\Desktop\\plan.md.', turns), []);
  assert.deepEqual(unproven('Saved to ~/Desktop/lost.md and C:\\Users\\a\\seo.docx.', turns), ['~/Desktop/lost.md', 'C:\\Users\\a\\seo.docx']);
});

test('only a task that acted but changed no file is told so, and never one that could have', () => {
  assert.equal(unchanged([turn('app'), turn('build')]), true);
  assert.equal(unchanged([turn('app'), turn('write')]), false);
  assert.equal(unchanged([turn('run')]), false);
  assert.equal(unchanged([turn('list'), turn('read')]), false);
  assert.equal(unchanged([]), false);
  assert.equal(unchanged([turn('list')], 'میں نے ~/Desktop/plan.md محفوظ کر دیا'), true);
  assert.equal(unchanged([], 'Saved to C:\\Users\\a\\plan.md'), true);
  assert.equal(unchanged([turn('write')], 'Saved to ~/Desktop/plan.md'), false);
});

const deps = (replies: Reply[], seen: string[]) => ({
  step: async (turns: Array<{ result: string }>) => { if (turns.length) seen.push(turns.at(-1)!.result); return replies.shift()!; },
  tool: async () => ({ ok: true, result: { sent: true } }),
  approve: async () => true,
  onStep: () => {},
});

test('a claimed file that was never written is sent back once, and the answer carries the record', async () => {
  const seen: string[] = [];
  const answer = await runTask(deps([
    { tool: 'app', args: { task: 'mail' } },
    { done: 'Emailed it and saved it to ~/Desktop/seo.md.', status: 'complete' },
    { done: 'Emailed it. It is not saved yet.', status: 'partial' },
  ], seen), new AbortController().signal);
  assert.match(seen.at(-1)!, /no successful step shows ~\/Desktop\/seo\.md/);
  assert.match(String(answer), /No file was saved or changed on your computer/);
});

test('a claim that stands after being asked is shown with the truth beside it, without another round', async () => {
  const replies: Reply[] = [{ tool: 'app', args: {} }, { done: 'Saved ~/x.md', status: 'complete' }, { done: 'Saved ~/x.md', status: 'complete' }];
  const answer = await runTask(deps(replies, []), new AbortController().signal);
  assert.equal(replies.length, 0);
  assert.match(String(answer), /No file was saved or changed on your computer/);
  assert.doesNotMatch(String(answer), /Completed/);
});

test('an action that keeps failing is pointed out even with successes in between and different messages', async () => {
  const seen: string[] = [];
  let tries = 0;
  const replies: Reply[] = [{ tool: 'write', args: { path: 'a' } }, { tool: 'info' }, { tool: 'write', args: { path: 'a' } }, { tool: 'info' }, { tool: 'write', args: { path: 'a' } }, { done: 'stopped', status: 'blocked' }];
  await runTask({ ...deps(replies, seen), tool: async (name: string) => name === 'write' ? { ok: false, error: `denied ${tries += 1}` } : { ok: true, result: { n: tries } } }, new AbortController().signal);
  assert.match(seen.at(-1)!, /This same action has failed 3 times/);
});

test('only the last measurement of each thing counts, and a saved scene is the scene measured before it was saved', () => {
  const turn = (result: string) => ({ tool: 'run', args: {}, result });
  assert.deepEqual(unsettled([turn('CHECK RESULT a.mp4: 2 open'), turn('CHECK RESULT b.png: 1 open')]), ['a.mp4 (2)', 'b.png (1)']);
  assert.deepEqual(unsettled([turn('CHECK RESULT a.mp4: 2 open'), turn('CHECK RESULT a.mp4: nothing open')]), []);
  assert.deepEqual(unsettled([turn('CHECK RESULT scene: 9 open (0.3 s)'), turn('CHECK RESULT chair.blend: nothing open (0.3 s)')]), []);
  assert.deepEqual(unsettled([turn('{"output":"CHECK RESULT it\'s one.png: 1 open"}')]), ["it's one.png (1)"]);
});
