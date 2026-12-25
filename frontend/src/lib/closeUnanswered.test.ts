import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeUnanswered, STOPPED_NOTE } from './closeUnanswered';

const user = { id: 'u', role: 'user' as const, content: 'Make a mortgage calculator', createdAt: 1 };

test('a chat left mid-answer says so on return', () => {
  assert.equal(closeUnanswered([user]).at(-1)?.content, STOPPED_NOTE);
  assert.equal(closeUnanswered([user, { id: 'a', role: 'assistant', content: '', createdAt: 2 }]).at(-1)?.content, STOPPED_NOTE);
});

test('an answered chat is left as it was', () => {
  const answered = [user, { id: 'a', role: 'assistant' as const, content: 'Here it is.', createdAt: 2 }];
  assert.equal(closeUnanswered(answered), answered);
  assert.deepEqual(closeUnanswered([]), []);
});

test('a reply the server is still writing is waited for, not called stopped', () => {
  const waiting = [user, { id: 'a', role: 'assistant' as const, content: '', createdAt: Date.now(), replyState: 'running' as const }];
  assert.equal(closeUnanswered(waiting), waiting);
  const old = [user, { ...waiting[1]!, createdAt: Date.now() - 11 * 60_000 }];
  assert.equal(closeUnanswered(old).at(-1)?.content, STOPPED_NOTE);
});

test('a lost reply is asked for again only when nothing was done for it and no file went with it', async () => {
  const { lostQuestion, LOST_REPLY, STOPPED_NOTE } = await import('./closeUnanswered');
  const now = 10_000_000, asked = { id: 'u', role: 'user', content: 'gold price', createdAt: now - 120_000 }, lost = { id: 'a', role: 'assistant', content: '', replyState: 'failed', replyError: LOST_REPLY };
  const of = (...list: unknown[]) => lostQuestion(list as never, now);
  assert.deepEqual(of(asked, lost), { prompt: 'gold price', before: 0 });
  assert.deepEqual(of(asked, { ...lost, replyError: undefined, content: STOPPED_NOTE }), { prompt: 'gold price', before: 0 });
  assert.equal(of(asked, { ...lost, replyError: 'the service was busy' }), undefined);
  assert.equal(of(asked, { ...lost, executionActivity: [{ label: 'Sent the mail', status: 'complete' }] }), undefined);
  assert.equal(of({ ...asked, attachedFiles: [{}] }, lost), undefined);
  assert.equal(of({ ...asked, createdAt: now - 5_000 }, lost), undefined, 'still on its way');
});
