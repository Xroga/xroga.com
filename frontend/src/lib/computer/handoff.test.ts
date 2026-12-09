import assert from 'node:assert/strict';
import test from 'node:test';
import { registerBrowserOperator, browserOperatorReady, runBrowserTask } from './handoff';

const signal = new AbortController().signal;

test('with no extension connected the model gets an honest, actionable error', async () => {
  const result = await runBrowserTask({ task: 'download my statement' }, signal, null);
  assert.equal(result.ok, false);
  assert.match(String(result.error), /not connected/);
});

test('a connected extension receives the task and its real result goes back to the model', async () => {
  const seen: unknown[] = [];
  const result = await runBrowserTask({ task: 'find the invoice', url: 'https://example.com/a' }, signal, async task => { seen.push(task); return { ok: true, text: 'Invoice 42 saved', files: ['C:\\Users\\a\\Downloads\\invoice.pdf'] }; });
  assert.deepEqual(seen, [{ task: 'find the invoice', url: 'https://example.com/a' }]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.result, { text: 'Invoice 42 saved', files: ['C:\\Users\\a\\Downloads\\invoice.pdf'] });
});

test('only web addresses are passed on, a missing task is refused, and a failure is reported as one', async () => {
  const urls: unknown[] = [];
  await runBrowserTask({ task: 'x', url: 'javascript:alert(1)' }, signal, async task => { urls.push(task.url); return { ok: true }; });
  assert.deepEqual(urls, [undefined]);
  assert.equal((await runBrowserTask({}, signal, async () => ({ ok: true }))).ok, false);
  const failed = await runBrowserTask({ task: 'x' }, signal, async () => ({ ok: false, error: 'login needed' }));
  assert.deepEqual(failed, { ok: false, error: 'login needed' });
  const thrown = await runBrowserTask({ task: 'x' }, signal, async () => { throw new Error('port closed'); });
  assert.match(String(thrown.error), /port closed/);
});

test('the extension side registers and unregisters one handler', () => {
  registerBrowserOperator(async () => ({ ok: true }));
  assert.equal(browserOperatorReady(), true);
  registerBrowserOperator(null);
  assert.equal(browserOperatorReady(), false);
});
