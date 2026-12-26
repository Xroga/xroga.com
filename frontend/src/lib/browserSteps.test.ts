import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserStep, onBrowserStep, tellBrowserStep, watchForEnd, type BrowserStep } from './browserSteps';

const after = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('each step of the browser is told in plain words, also one this page does not know', () => {
  assert.deepEqual(browserStep({ type: 'activity', tool: 'navigate', status: 'running' }), { now: 'Opening a page' });
  assert.deepEqual(browserStep({ type: 'activity', tool: 'navigate', status: 'done', stepId: 's1' }), { id: 's1', ok: true, did: 'Opened a page' });
  assert.deepEqual(browserStep({ type: 'activity', tool: 'click', status: 'failed', stepId: 's2' }), { id: 's2', ok: false, did: 'Did not work: clicking' });
  assert.deepEqual(browserStep({ type: 'activity', tool: 'hunt_leads', status: 'done', stepId: 's3' }), { id: 's3', ok: true, did: 'Did a step in the browser' });
  assert.equal(browserStep({ type: 'activity', status: 'running' }), undefined);
  assert.equal(browserStep({ type: 'finished' }), undefined);
});

test('steps reach the answer only while it listens', () => {
  const heard: BrowserStep[] = [];
  const stop = onBrowserStep(step => heard.push(step));
  tellBrowserStep({ type: 'activity', tool: 'read', status: 'running' });
  stop();
  tellBrowserStep({ type: 'activity', tool: 'read', status: 'running' });
  assert.deepEqual(heard, [{ now: 'Reading the page' }]);
});

test('a run that ended unheard is reported once; a working one is left alone', async () => {
  let status = 'running', asked = 0;
  const ended: string[] = [];
  const watch = watchForEnd(async () => { asked += 1; return { status }; }, id => ended.push(id), 20);
  watch.heard({ type: 'run', runId: 'r1' });
  await after(70);
  assert.ok(asked >= 1);
  assert.deepEqual(ended, []);
  status = 'completed';
  await after(80);
  assert.deepEqual(ended, ['r1']);
  watch.heard({ type: 'activity', runId: 'r2' });
  watch.heard({ type: 'finished', runId: 'r2' });
  await after(50);
  assert.deepEqual(ended, ['r1']);
});
