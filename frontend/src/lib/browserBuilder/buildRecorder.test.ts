import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildRecorder, type BuildRecord } from './buildRecorder';
import { newBuildSession, type BuildSession } from './loop';

const session = (patch: Partial<BuildSession>): BuildSession => ({ ...newBuildSession('build-12345678', 'Make a tip calculator'), ...patch });

test('changes are grouped into one send and the end is sent at once, with names and sizes but no file text', async () => {
  const sent: BuildRecord[] = [];
  let clock = 0;
  const recorder = createBuildRecorder('trace-12345678', async (record) => { sent.push(record); }, { now: () => ++clock, delayMs: 15 });
  recorder.record(session({ status: 'planning' }));
  recorder.record(session({ status: 'writing', files: { 'index.html': '<html>secret body</html>' } }));
  recorder.record(session({ status: 'writing', files: { 'index.html': '<html>secret body</html>' } }));
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.events.length, 2, 'an unchanged state adds no event');
  recorder.record(session({ status: 'done', files: { 'index.html': '<html>secret body</html>' } }), true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(sent.length, 2);
  assert.equal(sent[1]!.status, 'done');
  assert.deepEqual(sent[1]!.events.at(-1)!.files, [{ path: 'index.html', size: 24 }]);
  assert.equal(JSON.stringify(sent).includes('secret body'), false);
});

test('a failed send never throws into the build', async () => {
  const recorder = createBuildRecorder('trace-12345678', async () => { throw new Error('offline'); }, { delayMs: 1 });
  recorder.record(session({ status: 'done' }), true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(true);
});
