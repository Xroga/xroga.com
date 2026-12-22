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
