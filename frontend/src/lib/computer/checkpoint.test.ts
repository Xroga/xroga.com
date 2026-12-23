import assert from 'node:assert/strict';
import test from 'node:test';
import { addArtifact, beginGoal, checkpoint, clearCheckpoint, markBlocked, markDone, renderCheckpoint, dropTask, keepTask, savedTask, setCheckpointOwner, stoppedTask, setRemaining } from './checkpoint';
import { runBrowserTask } from './handoff';
import { saveBuild } from './saveBuild';

const signal = new AbortController().signal;

test('nothing is said until there is something to say, then the reader sees goal, done, remaining, results and next at once', () => {
  clearCheckpoint();
  assert.deepEqual(renderCheckpoint(), []);
  beginGoal('make my shop site and save it on my desktop');
  markDone('Builder built the site', 'Builder project p1');
  setRemaining(['Save the project in a folder on the desktop', 'Open it']);
  const [text] = renderCheckpoint();
  assert.ok(text!.startsWith('HAND-OVER CHECKPOINT'));
  for (const part of ['Goal: make my shop site', 'Done:\n- Builder built the site', 'Remaining:\n- Save the project', 'Results and where they are:\n- Builder project p1', 'Next: Save the project in a folder on the desktop']) assert.ok(text!.includes(part), part);
});

test('nothing is cut to a length: a long result is kept whole', () => {
  clearCheckpoint(); beginGoal('x');
  const long = 'result '.repeat(2000);
  markDone(long);
  assert.ok(renderCheckpoint()[0]!.includes(long.trim()));
});

test('the same request carries on, a new request starts fresh but files stay known', () => {
  clearCheckpoint(); beginGoal('first job'); markDone('one'); addArtifact('C:\out\a.txt');
  beginGoal('first job');
  assert.deepEqual(checkpoint().done, ['one']);
  beginGoal('second job');
  assert.deepEqual(checkpoint().done, []);
  assert.deepEqual(checkpoint().artifacts, ['C:\out\a.txt']);
});

test('a block says exactly what to resolve, and finishing something clears the block', () => {
  clearCheckpoint(); beginGoal('job'); markBlocked('The folder D:\site already exists');
  assert.ok(renderCheckpoint()[0]!.includes('Next: Resolve what is blocked'));
  markDone('Chose another folder');
  assert.deepEqual(checkpoint().blocked, []);
});

test('the browser, a saved build and repeats all update the same checkpoint without duplicates', async () => {
  clearCheckpoint(); beginGoal('get the invoice and keep it with my site');
  await runBrowserTask({ task: 'get the invoice' }, signal, async () => ({ ok: true, text: 'Invoice 42', files: ['C:\Users\a\Downloads\invoice.pdf'] }), { mode: 'auto', approved: false });
  const source = { download: async () => ({ blob: new Blob([new Uint8Array(5)]), filename: 'site.zip' }) };
  await saveBuild('pcp', { to: 'D:\cp-site' }, true, async () => ({ ok: true, result: {} }), source);
  await saveBuild('pcp', { to: 'D:\cp-site' }, true, async () => ({ ok: true, result: {} }), source);
  const done = checkpoint().done;
  assert.equal(done.length, 2);
  assert.ok(checkpoint().artifacts.some(item => item.includes('invoice.pdf')));
  assert.ok(checkpoint().artifacts.some(item => item.includes('D:\cp-site')));
});

test('unfinished work survives a follow-up and a reload, and stays with its own account', () => {
  const data = new Map<string, string>();
  const store = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
  setCheckpointOwner('a', store); clearCheckpoint();
  beginGoal('sort my downloads'); markDone('made the folders'); setRemaining(['move the pictures']);
  beginGoal('continue');
  assert.deepEqual([checkpoint().goal, checkpoint().remaining], ['sort my downloads', ['move the pictures']]);
  setCheckpointOwner('b', store);
  assert.deepEqual(renderCheckpoint(), []);
  setCheckpointOwner('a', store);
  assert.deepEqual(checkpoint().done, ['made the folders']);
  setCheckpointOwner('', store);
  assert.deepEqual(renderCheckpoint(), []);
});

test('saved steps come back for the same request or "continue", and only their own task removes them', () => {
  const data = new Map<string, string>();
  setCheckpointOwner('saved-task-owner', { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } });
  keepTask({ request: 'tidy my downloads', turns: [{ tool: 'list', args: {}, result: '[]' }] });
  assert.equal(savedTask('Tidy my Downloads')?.turns.length, 1);
  assert.equal(savedTask('continue')?.request, 'tidy my downloads');
  assert.equal(savedTask('what is the weather'), undefined);
  dropTask('another task');
  assert.ok(savedTask('continue'));
  dropTask('tidy my downloads');
  assert.equal(savedTask('continue'), undefined);
});

test('a brand-new task is never handed over as if it were already finished', () => {
  clearCheckpoint();
  beginGoal('make a folder and cut a video in it');
  assert.deepEqual(renderCheckpoint(), []);
  // Files from other work stay known, but say plainly that this goal has not begun.
  addArtifact('C:\\Users\\me\\old.pdf');
  const [text] = renderCheckpoint();
  assert.match(text!, /old\.pdf/);
  assert.match(text!, /Next: Nothing has been done for this goal yet/);
  assert.doesNotMatch(text!, /Nothing is left/);
  markDone('made the folder');
  assert.match(renderCheckpoint()[0]!, /Done:\n- made the folder[\s\S]*Next: Nothing is left unless/);
  clearCheckpoint();
});

test('a message after Stop is told what the stopped task of the same chat did, and nothing of another chat', () => {
  const data = new Map<string, string>();
  setCheckpointOwner('stopped-owner', { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } });
  const run = { tool: 'run', args: { command: 'blender scene.py' }, result: '{"exitCode":0}' };
  keepTask({ request: 'make a chair', turns: [run, { tool: 'edit', args: { path: 's.py' }, result: 'Failed: not found' }, run, { tool: 'info', args: {}, result: 'note' }] });
  const say = (tool: string, args: Record<string, unknown>) => `${tool} ${String(args.command ?? args.path ?? '')}`;
  const [note] = stoppedTask('the back is floating', ['Person: make a chair\nYou: You stopped this reply.'], say);
  assert.match(note!, /stopped before it ended: "make a chair"/);
  assert.match(note!, /- edit s\.py \(failed\)\n- run blender scene\.py \(worked\)$/);
  assert.deepEqual(stoppedTask('the back is floating', ['Person: hello'], say), []);
  assert.deepEqual(stoppedTask('make a chair', ['Person: make a chair'], say), []);
  dropTask();
});
