import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_LASTS_MS, createChatActivity } from './chatActivity';

const store = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }; };

test('each chat counts its own running commands and shows how the last one ended', () => {
  const s = store(), activity = createChatActivity(() => s);
  activity.began('one', 'a', 'build');
  activity.began('one', 'b', 'side');
  activity.began('two', 'c', 'answer');
  assert.equal(activity.marks().get('one')!.running, 2);
  assert.equal(activity.marks().get('two')!.running, 1);
  activity.ended('one', 'a', 'done');
  assert.deepEqual(activity.marks().get('one'), { running: 1 });
  activity.ended('one', 'b', 'failed');
  assert.deepEqual(activity.marks().get('one'), { running: 0, ended: 'failed' });
  assert.equal(activity.marks().get('two')!.running, 1);
  activity.seen('one');
  assert.equal(activity.marks().get('one'), undefined);
});

test('an ending seen as it happens leaves no dot', () => {
  const s = store(), activity = createChatActivity(() => s);
  activity.began('one', 'a', 'answer');
  activity.ended('one', 'a', 'done', false);
  assert.equal(activity.marks().get('one'), undefined);
});

test('after a reload a server answer and a build stay, what only the page held does not', () => {
  const s = store(), first = createChatActivity(() => s);
  first.began('one', 'a', 'answer');
  first.began('one', 'b', 'build');
  first.began('two', 'c', 'side');
  const again = createChatActivity(() => s);
  assert.equal(again.marks().get('one')!.running, 2);
  assert.equal(again.jobs().find((j) => j.id === 'a')!.job.away, true);
  assert.equal(again.marks().get('two')?.running ?? 0, 0);
});

test('an answer that never reports back is not shown as running for ever', () => {
  let time = 1000;
  const s = store(), activity = createChatActivity(() => s, () => time);
  activity.began('one', 'a', 'answer');
  time += ANSWER_LASTS_MS + 1;
  assert.equal(activity.marks().get('one')!.running, 0);
});
