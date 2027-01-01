import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeUnanswered, CUT_OFF } from './closeUnanswered';
import { claimTurn, unanswered } from './carryOnUnanswered';
import { noteHeld, withMissing } from './chatMerge';

const now = Date.now();
const user = { id: 'u', role: 'user' as const, content: 'Make a mortgage calculator', createdAt: now - 60_000 };
const empty = { id: 'a', role: 'assistant' as const, content: '', createdAt: now - 59_000 };

test('a recent message cut off before any work goes on by itself, and nothing is written into the chat', () => {
  const chat = [user, empty];
  assert.equal(closeUnanswered(chat), chat);
  assert.deepEqual(unanswered(chat)?.rest, []);
  assert.equal(unanswered([user])?.question, user);
});

test('what cannot go on by itself is marked as failed, never filled with words that count as the answer', () => {
  const withFile = { ...user, attachedFiles: [{ name: 'a.pdf' }] as never };
  for (const chat of [[withFile, empty], [{ ...user, createdAt: now - 2 * 86_400_000 }, empty], [withFile]]) {
    const last = closeUnanswered(chat).at(-1)!;
    assert.equal(last.content, '');
    assert.equal(last.replyState, 'failed');
    assert.equal(last.replyError, CUT_OFF);
  }
});

test('an answered, stopped, failed or still running reply is left alone', () => {
  for (const reply of [{ ...empty, content: 'Here it is.' }, { ...empty, stopped: true, content: 'You stopped this reply.' }, { ...empty, replyState: 'failed' as const }, { ...empty, replyState: 'running' as const, createdAt: now }]) {
    const chat = [user, reply];
    assert.equal(unanswered(chat), undefined);
    assert.equal(closeUnanswered(chat), chat);
  }
  assert.deepEqual(closeUnanswered([]), []);
});

test('work that already ran steps on the computer is not started again from here', () => {
  const chat = [user, { ...empty, executionActivity: [{ id: 'x:computer-step-1', label: 'Opened it', status: 'complete' }] as never }];
  assert.equal(unanswered(chat), undefined);
  assert.equal(closeUnanswered(chat), chat);
});

test('one tab sends it again, twice at most for the same words', async () => {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  let busy = false;
  const locks = { request: async (_name: string, _options: unknown, run: (lock: unknown) => unknown) => run(busy ? null : {}) } as unknown as LockManager;
  const ask = (id: string) => claimTurn('me:chat', { ...user, id }, store, locks);
  busy = true;
  assert.equal(await ask('1'), 'busy');
  busy = false;
  assert.equal(await ask('1'), 'yes');
  assert.equal(await ask('1'), 'busy');
  assert.equal(await ask('2'), 'yes');
  assert.equal(await ask('3'), 'spent');
});

test('two open copies of a chat keep each other’s messages, and one removed here stays removed', () => {
  const m = (id: string, createdAt: number) => ({ id, createdAt });
  noteHeld('c', [m('1', 1), m('2', 2), m('removed', 3)]);
  const saved = withMissing('c', [m('1', 1), m('2', 2), m('mine', 9)], [m('1', 1), m('2', 2), m('removed', 3), m('theirs', 5)]);
  assert.deepEqual(saved.map((message) => message.id), ['1', '2', 'theirs', 'mine']);
  // Saving again still keeps it, although this page never showed it.
  assert.ok(withMissing('c', [m('1', 1), m('mine', 9)], saved).some((message) => message.id === 'theirs'));
});

test('words added to work that was running are answered by that work and never sent again', () => {
  const added = { id: 'added', role: 'user' as const, content: 'Also add a story section.', createdAt: Date.now(), joinedRun: true as const };
  assert.equal(unanswered([added]), undefined);
});
