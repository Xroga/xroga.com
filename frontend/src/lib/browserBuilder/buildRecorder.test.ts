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

test('every step is recorded with its time and outcome, as counts only', async () => {
  const { timedSteps } = await import('./buildRecorder');
  const steps: Array<{ name: string; ms: number; ok: boolean; detail?: string }> = [];
  let clock = 0;
  const deps = timedSteps({
    write: async () => { clock += 1200; return { files: { 'index.html': '<p>secret text</p>' } }; },
    check: async () => { clock += 300; return { failures: ['x'], checked: ['a', 'b'], unchecked: [] }; },
    look: async () => { clock += 50; throw new Error('look failed'); },
    report: () => undefined,
  }, (step) => steps.push(step), () => clock);
  await deps.write();
  await deps.check();
  await assert.rejects(deps.look());
  assert.deepEqual(steps.map((step) => [step.name, step.ms, step.ok]), [['write', 1200, true], ['check', 300, true], ['look', 50, false]]);
  assert.equal(steps[0]!.detail, '1 files');
  assert.equal(steps[1]!.detail, '2 passed, 1 failed');
  assert.ok(!JSON.stringify(steps).includes('secret text'), 'never file contents');
});

test('a recorded step travels in the build record', async () => {
  const sent: Array<{ events: Array<{ step?: { name: string } }> }> = [];
  const recorder = createBuildRecorder('trace-1234', async (record) => { sent.push(record); }, { delayMs: 0 });
  recorder.record({ id: 'build-12345678', request: 'r', status: 'writing', repairs: 0, files: {}, plan: [] } as never);
  recorder.step({ name: 'write', ms: 10, ok: true });
  recorder.record({ id: 'build-12345678', request: 'r', status: 'done', repairs: 0, files: {}, plan: [] } as never, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(sent.at(-1)!.events.some((event) => event.step?.name === 'write'));
});
