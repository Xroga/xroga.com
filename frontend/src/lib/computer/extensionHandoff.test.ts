import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createExtensionHandoff } from './extensionHandoff';

const RUN = '11111111-1111-4111-8111-111111111111';
const setup = (run = { status: 'completed', result: { text: 'Saved the invoice.' } }, busy = false) => {
  const sent: Array<{ type: string; goal?: string; startUrl?: string; runId?: string }> = [];
  const handoff = createExtensionHandoff({ port: () => ({ postMessage: m => sent.push(m) }), busy: () => busy, loadRun: async () => run });
  return { sent, handoff };
};

test('the web job goes to the extension with its context, and the real result and files come back', async () => {
  const { sent, handoff } = setup();
  const answer = handoff.handler({ task: 'Download the invoice', url: 'https://example.com', context: 'Documents folder found' }, new AbortController().signal);
  assert.equal(sent[0].type, 'start-task');
  assert.match(sent[0].goal!, /Download the invoice[\s\S]*Documents folder found/);
  assert.equal(sent[0].startUrl, 'https://example.com');
  handoff.onMessage({ type: 'run', runId: RUN });
  handoff.onMessage({ type: 'finished', runId: RUN, files: ['C:\\Users\\a\\Downloads\\invoice.pdf', 7] });
  assert.deepEqual(await answer, { ok: true, text: 'Saved the invoice.', files: ['C:\\Users\\a\\Downloads\\invoice.pdf'] });
});

test('Stop cancels the run, even one that is announced after the Stop', async () => {
  const { sent, handoff } = setup();
  const abort = new AbortController();
  const answer = handoff.handler({ task: 'Read my mail' }, abort.signal);
  abort.abort();
  assert.equal((await answer).ok, false);
  handoff.onMessage({ type: 'run', runId: RUN });
  assert.deepEqual(sent.at(-1), { type: 'cancel-task', runId: RUN });
});

test('a failed run, a lost connection and a busy browser are reported as they are', async () => {
  const failed = setup({ status: 'failed', result: { text: '' } });
  const first = failed.handoff.handler({ task: 'x' }, new AbortController().signal);
  failed.handoff.onMessage({ type: 'run', runId: RUN });
  failed.handoff.onMessage({ type: 'finished', runId: RUN });
  assert.match((await first).error!, /failed/);
  const lost = setup();
  const second = lost.handoff.handler({ task: 'x' }, new AbortController().signal);
  lost.handoff.onMessage({ type: 'disconnected' });
  assert.match((await second).error!, /disconnected/);
  const busy = setup(undefined, true);
  assert.match((await busy.handoff.handler({ task: 'x' }, new AbortController().signal)).error!, /another task/);
  assert.equal(busy.sent.length, 0);
});
