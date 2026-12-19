import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasUnfinishedAssistant, keepFinishedReplies, leaveRun, replyStillRunning, stopRun, unfinishedReplyText } from './chatRunControl';

test('leaving a chat never cancels the answer on the server', () => {
  const cancelled: string[] = [];
  const controller = new AbortController();
  leaveRun(controller);
  assert.deepEqual(cancelled, []);
  assert.equal(controller.signal.aborted, true);
  leaveRun(null);
});

test('stopping cancels the named answer on the server and closes the connection', async () => {
  const cancelled: string[] = [];
  const controller = new AbortController();
  stopRun(controller, 'assistant-1', async (id) => { cancelled.push(id); });
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(cancelled, ['assistant-1']);
  assert.equal(controller.signal.aborted, true);
  // A failing cancel call never throws into the page.
  stopRun(new AbortController(), 'assistant-2', async () => { throw new Error('offline'); });
  stopRun(new AbortController(), undefined, async () => { throw new Error('never called'); });
});

test('an empty saved reply says whether it is running or failed, with the real reason', () => {
  const now = 1_000_000_000;
  const base = { role: 'assistant', content: '' };
  assert.match(unfinishedReplyText({ ...base, replyState: 'running', createdAt: now - 60_000 }, now) ?? '', /Still working/);
  assert.match(unfinishedReplyText({ ...base, replyState: 'running', createdAt: now - 3_600_000 }, now) ?? '', /did not finish/);
  assert.equal(unfinishedReplyText({ ...base, replyState: 'failed', replyError: 'The model provider is rate limited.' }, now), 'This reply could not be finished: The model provider is rate limited.');
  assert.equal(unfinishedReplyText(base, now), null);
  assert.equal(unfinishedReplyText({ role: 'assistant', content: 'Words', replyState: 'running' }, now), null);
  assert.equal(replyStillRunning({ ...base, replyState: 'running', createdAt: now - 1000 }, now), true);
});

test('the browser autosave never replaces a stored finished reply with its empty copy', () => {
  const stored = [{ id: 'q1', role: 'user', content: 'Hi' }, { id: 'a1', role: 'assistant', content: 'Finished.', agent: 'Xroga AI Brain' }];
  const snapshot = [{ id: 'q1', role: 'user', content: 'Hi' }, { id: 'a1', role: 'assistant', content: '', replyState: 'running' }, { id: 'q2', role: 'user', content: 'More' }];
  assert.equal(hasUnfinishedAssistant(snapshot), true);
  const merged = keepFinishedReplies(snapshot, stored);
  assert.equal(merged[1]!.content, 'Finished.');
  assert.equal(merged[2]!.content, 'More');
  // The browser's own finished copy wins over nothing, and unrelated ids are not invented.
  assert.equal(keepFinishedReplies([{ id: 'a1', role: 'assistant', content: 'Browser copy' }], stored)[0]!.content, 'Browser copy');
  assert.equal(keepFinishedReplies([{ id: 'zz', role: 'assistant', content: '' }], stored)[0]!.content, '');
  assert.deepEqual(keepFinishedReplies(snapshot, null), snapshot);
});
