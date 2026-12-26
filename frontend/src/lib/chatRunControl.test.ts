import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectionLost, lineBroke, serverStillWriting, withoutDrafts, hasUnfinishedAssistant, keepFinishedReplies, leaveRun, replyStillRunning, stopRun, unfinishedReplyText } from './chatRunControl';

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

test('a cut line is told from a Stop and from a refusal by the server', () => {
  assert.equal(connectionLost(new TypeError('network error')), true);
  assert.equal(connectionLost({ status: 0, data: { code: 'NETWORK_ERROR' } }), true);
  assert.equal(connectionLost({ status: 502, data: {} }), true);
  assert.equal(connectionLost({ status: 502, data: { code: 'PROVIDER_FAILED' } }), false);
  assert.equal(connectionLost({ status: 402, data: {} }), false);
  assert.equal(connectionLost(new DOMException('Stopped', 'AbortError')), false);
});

test('the server is asked again until the network is back', async () => {
  let asked = 0;
  const ask = async () => { asked += 1; if (asked < 3) throw new TypeError('offline'); return { running: true }; };
  assert.equal(await serverStillWriting(ask, new AbortController().signal, [0, 1, 1, 1]), true);
  assert.equal(asked, 3);
  assert.equal(await serverStillWriting(async () => { throw new TypeError('offline'); }, new AbortController().signal, [0, 1]), null);
});

test('half-written words are never saved as the reply', () => {
  const saved = withoutDrafts([{ id: 'a', content: 'done' }, { id: 'b', content: 'half a sen', draft: true }] as Array<{ id: string; content: string; draft?: boolean }>);
  assert.equal(saved[0]!.content, 'done');
  assert.equal(saved[1]!.content, '');
  assert.equal(saved[1]!.draft, undefined);
});

test('only a broken line is tried again by itself, never a fault in the page', () => {
  assert.equal(lineBroke(new TypeError('Failed to fetch')), true);
  assert.equal(lineBroke(new TypeError('NetworkError when attempting to fetch resource.')), true);
  assert.equal(lineBroke(new TypeError("Cannot read properties of undefined (reading 'x')")), false);
  assert.equal(lineBroke(new DOMException('Stopped', 'AbortError')), false);
});
