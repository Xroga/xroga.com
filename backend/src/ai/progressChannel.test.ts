import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectedAppLabel, gatePartial, partialReporter, trackProgress, withPartialSink, withProgressSink, type ProgressStepFrame, showDraft } from './progressChannel.js';

test('tracked work reports start and finish and returns its result unchanged', async () => {
  const frames: ProgressStepFrame[] = [];
  const result = await withProgressSink((f) => frames.push(f), () => trackProgress('Reading an app', () => 'Read an app', async () => 42));
  assert.equal(result, 42);
  assert.deepEqual(frames.map((f) => [f.activityStatus, f.message]), [['running', 'Reading an app'], ['completed', 'Read an app']]);
  assert.equal(frames[0]!.activityId, frames[1]!.activityId);
});

test('a failure is reported and the same error is thrown; with no listener nothing is reported', async () => {
  const frames: ProgressStepFrame[] = [];
  const error = new Error('x');
  await assert.rejects(withProgressSink((f) => frames.push(f), () => trackProgress('Updating', () => 'Updated', async () => { throw error; })), (caught) => caught === error);
  assert.equal(frames.at(-1)!.activityStatus, 'failed');
  assert.equal(await trackProgress('Reading', () => 'Read', async () => 1), 1);
});

test('connected app labels come from the tool name only', () => {
  assert.equal(connectedAppLabel('GMAIL_FETCH_EMAILS'), 'Gmail: fetch emails');
  assert.equal(connectedAppLabel('NOTION'), 'Notion');
});

test('partial answer text reaches only a listening request, paced, always as the whole text so far', async () => {
  assert.equal(partialReporter(), undefined, 'no listener: the model call collects nothing');
  const seen: string[] = [];
  let now = 0;
  await withPartialSink((text) => seen.push(text), async () => {
    const report = partialReporter(() => now)!;
    report('Hel');
    report('lo ');
    now = 150;
    report('wor');
    now = 300;
    report('ld');
  });
  assert.deepEqual(seen, ['Hel', 'Hello wor', 'Hello world']);
});

test('the first piece is shown at once and the last batch is flushed while the provider pauses', async () => {
  const seen: string[] = [];
  let now = 0;
  const pending: Array<{ run: () => void; ms: number; cancelled: boolean }> = [];
  const later = (run: () => void, ms: number) => {
    const job = { run, ms, cancelled: false };
    pending.push(job);
    return () => { job.cancelled = true; };
  };
  withPartialSink((text) => seen.push(text), () => {
    const report = partialReporter(() => now, later)!;
    report('First');
    assert.deepEqual(seen, ['First'], 'no wait before the first visible text');
    now = 20;
    report(' delta');
    assert.equal(pending.length, 1);
    assert.equal(pending[0]!.ms, 130, 'flush waits only for the rest of the batching window');
    // The provider pauses: no further pieces arrive. The scheduled flush shows the held text.
    now = 150;
    pending[0]!.run();
  });
  assert.deepEqual(seen, ['First', 'First delta']);
});

test('a burst never sends the same text twice and never schedules more than one flush', () => {
  const seen: string[] = [];
  let now = 0;
  let scheduled = 0;
  let flush: (() => void) | undefined;
  withPartialSink((text) => seen.push(text), () => {
    const report = partialReporter(() => now, (run) => { scheduled++; flush = run; return () => { flush = undefined; }; })!;
    report('a');
    for (let i = 0; i < 50; i++) { now += 1; report('b'); }
    assert.equal(scheduled, 1);
    now = 200;
    report('c');
    assert.equal(flush, undefined, 'an immediate send cancels the pending flush');
  });
  assert.deepEqual(seen, ['a', `a${'b'.repeat(50)}c`]);
});

test('a failing listener never breaks the model call', async () => {
  await withPartialSink(() => { throw new Error('x'); }, async () => { partialReporter()!('text'); });
});

test('a finished draft is shown at once to whoever is listening, and to nobody otherwise', () => {
  const shown: Array<[string, boolean | undefined]> = [];
  showDraft('nobody is listening');
  withPartialSink((text, written) => shown.push([text, written]), () => { showDraft('The whole answer.'); showDraft('   '); });
  assert.deepEqual(shown, [['The whole answer.', true]]);
});

test('of two raced answers only the one allowed reaches the reader, and nothing changes without a listener', async () => {
  const seen: string[] = [];
  let shownLane = 0;
  await withPartialSink(text => { seen.push(text); }, async () => {
    await Promise.all([0, 1].map(lane => gatePartial(() => shownLane === lane, async () => {
      await new Promise(resolve => setTimeout(resolve, lane ? 5 : 1));
      partialReporter()?.(`lane ${lane}`);
    })));
  });
  assert.deepEqual(seen, ['lane 0']);
  assert.equal(gatePartial(() => false, () => 'ran'), 'ran');
  assert.equal(partialReporter(), undefined);
  shownLane = 1;
});

test('a streamed answer waits longer before a second request when it reads more', async () => {
  const { answerHedgeAfterMs } = await import('./pipeline.js');
  assert.equal(answerHedgeAfterMs(0), 6_000);
  assert.equal(answerHedgeAfterMs(12_000), 8_000);
  assert.equal(answerHedgeAfterMs(60_000), 12_000);
});
