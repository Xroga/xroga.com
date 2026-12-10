import assert from 'node:assert/strict';
import test from 'node:test';
import { registerBrowserOperator, browserOperatorReady, runBrowserTask } from './handoff';

const signal = new AbortController().signal;

test('with no extension connected the model gets an honest, actionable error', async () => {
  const result = await runBrowserTask({ task: 'download my statement' }, signal, null, { mode: 'auto', approved: false });
  assert.equal(result.ok, false);
  assert.match(String(result.error), /not connected/);
});

test('a connected extension receives the task and its real result goes back to the model', async () => {
  const seen: unknown[] = [];
  const result = await runBrowserTask({ task: 'find the invoice', url: 'https://example.com/a' }, signal, async task => { seen.push(task); return { ok: true, text: 'Invoice 42 saved', files: ['C:\\Users\\a\\Downloads\\invoice.pdf'] }; }, { mode: 'auto', approved: false });
  assert.deepEqual(seen, [{ task: 'find the invoice', url: 'https://example.com/a', mode: 'auto' }]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.result, { text: 'Invoice 42 saved', files: ['C:\\Users\\a\\Downloads\\invoice.pdf'] });
});

test('only web addresses are passed on, a missing task is refused, and a failure is reported as one', async () => {
  const urls: unknown[] = [];
  await runBrowserTask({ task: 'x', url: 'javascript:alert(1)' }, signal, async task => { urls.push(task.url); return { ok: true }; }, { mode: 'full', approved: false });
  assert.deepEqual(urls, [undefined]);
  assert.equal((await runBrowserTask({}, signal, async () => ({ ok: true }), { mode: 'full', approved: false })).ok, false);
  const failed = await runBrowserTask({ task: 'x' }, signal, async () => ({ ok: false, error: 'login needed' }), { mode: 'full', approved: false });
  assert.deepEqual(failed, { ok: false, error: 'login needed' });
  const thrown = await runBrowserTask({ task: 'x' }, signal, async () => { throw new Error('port closed'); }, { mode: 'full', approved: false });
  assert.match(String(thrown.error), /port closed/);
});

test('the extension side registers and unregisters one handler', () => {
  registerBrowserOperator(async () => ({ ok: true }));
  assert.equal(browserOperatorReady(), true);
  registerBrowserOperator(null);
  assert.equal(browserOperatorReady(), false);
});

test('in ask mode the person must press Allow first, and the extension is told the mode', async () => {
  let ran = 0; const modes: unknown[] = [];
  const use = async (task: { mode?: string }) => { ran += 1; modes.push(task.mode); return { ok: true }; };
  const asked = await runBrowserTask({ task: 'post my update' }, signal, use, { mode: 'ask', approved: false });
  assert.equal(asked.needsApproval, true);
  assert.equal(ran, 0);
  assert.equal((await runBrowserTask({ task: 'post my update' }, signal, use, { mode: 'ask', approved: true })).ok, true);
  assert.deepEqual(modes, ['ask']);
});

import { NO_COMPUTER, noComputer, registerBrowserOperator as register } from './handoff';

test('with only the extension connected, the lead is told it has a browser and no computer', () => {
  assert.equal(noComputer(), NO_COMPUTER);
  register(async () => ({ ok: true }));
  try { assert.equal(noComputer(), `${NO_COMPUTER} The Xroga browser extension is connected.`); }
  finally { register(null); }
});
