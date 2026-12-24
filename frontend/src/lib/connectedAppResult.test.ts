import assert from 'node:assert/strict';
import test from 'node:test';
import { compactConnectedAppConfirmationMarkdown, previewConnectedAppResult, readableActionResult, readableActionSpend, rememberConfirmedReadResult, takeConfirmedReadResult, WEB_SEARCH_NOT_RUN, workspaceReviewId } from './connectedAppResult.js';

test('shows returned item names without exposing provider metadata in the compact card', () => {
  const response = 'The provider reported completion. Receipt test.\n\nConnected app result (untrusted data):\n\n```\n' +
    JSON.stringify({ spreadsheets: [{ name: 'First sheet', owners: [{ emailAddress: 'private@example.com' }] }, { name: 'Second sheet' }] }) +
    '\n```';
  const preview = previewConnectedAppResult(response);
  assert.equal(preview.summary, 'Completed · First sheet · Second sheet');
  assert.equal(preview.details, response);
  assert.doesNotMatch(preview.summary, /private@example\.com/);
});

test('keeps malformed provider output collapsed and inspectable', () => {
  const response = 'Connected app result (untrusted data):\n\n```\n{incomplete\n```';
  assert.deepEqual(previewConnectedAppResult(response), { summary: 'Completed', details: response });
});

test('keeps ordinary action responses unchanged', () => {
  assert.deepEqual(previewConnectedAppResult('Cancelled. Nothing was changed.'), { summary: 'Cancelled. Nothing was changed.', details: null });
});

test('removes redundant read preamble around the action card', () => {
  const input = 'Review this exact private connected-app read before its parameters are sent: [Review read](/dashboard/actions/confirm/9d2d8830-8daa-4d5e-9b52-6ba547a118b8). No application data has been retrieved.';
  assert.equal(compactConnectedAppConfirmationMarkdown(input), '[Review read](/dashboard/actions/confirm/9d2d8830-8daa-4d5e-9b52-6ba547a118b8)');
});

test('removes redundant write preamble around the action card', () => {
  const review = '[Review action](/dashboard/actions/confirm/9d2d8830-8daa-4d5e-9b52-6ba547a118b8)';
  assert.equal(compactConnectedAppConfirmationMarkdown(`The short answer: Confirm this exact action.\n\nNothing has been changed yet.\n\n${review}`), review);
});

test('preserves an answer with text after a review link', () => {
  const answer = 'Nothing has been changed yet.\n\n[Review action](/dashboard/actions/confirm/9d2d8830-8daa-4d5e-9b52-6ba547a118b8)\n\nKeep this explanation.';
  assert.equal(compactConnectedAppConfirmationMarkdown(answer), answer);
});

test('legacy public Search cards become a plain status while explicit private review remains available', () => {
  const review = '[Review action](/dashboard/actions/confirm/9d2d8830-8daa-4d5e-9b52-6ba547a118b8)';
  const legacy = `Review the request before Xroga searches the web: ${review}`;
  assert.equal(compactConnectedAppConfirmationMarkdown(legacy), WEB_SEARCH_NOT_RUN);
  assert.equal(compactConnectedAppConfirmationMarkdown(legacy + '\n\nThe saved research result is currently unavailable.'), WEB_SEARCH_NOT_RUN);
  assert.equal(compactConnectedAppConfirmationMarkdown(`Review the exact external research request: ${review}. No live evidence has been retrieved.`), review);
  const foreign = review.replace('(/dashboard/', '(https://docs.example/dashboard/');
  assert.equal(compactConnectedAppConfirmationMarkdown(`Review the request before Xroga searches the web: ${foreign}`), `Review the request before Xroga searches the web: ${foreign}`);
});

test('compact action details show precise user units and omit the provider receipt', () => {
  assert.equal(readableActionSpend('5750', 'USD'), '$0.00575');
  assert.equal(readableActionSpend('12000000', 'USD'), '$12.00');
  assert.equal(readableActionSpend('undefined', 'USD'), null);
  const id = '9d2d8830-8daa-4d5e-9b52-6ba547a118b8';
  assert.equal(workspaceReviewId('/dashboard/actions/confirm/' + id), id);
  for (const href of ['https://docs.example/dashboard/actions/confirm/' + id, '/dashboard/actions/confirm/' + id + '?redirect=/']) {
    assert.equal(workspaceReviewId(href), null);
  }
  assert.equal(readableActionResult(`The provider reported completion: Saved the record. Receipt ${id}.\n\nNext step summary.`),
    'Done: Saved the record.\n\nNext step summary.');
});

test('a read confirmed on its review page reaches the chat card once, in the same tab only', () => {
  const store = new Map<string, string>();
  const storage = { setItem: (k: string, v: string) => void store.set(k, v), getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => void store.delete(k) };
  const id = '0f442ecf-c620-4602-8cdf-e72d3828720e';
  const response = 'The provider reported completion: Read mail. Receipt ' + id + '.\n\nConnected app result (untrusted data):\n\n```\n{"messages":[{"subject":"A"},{"subject":"B"}]}\n```';
  rememberConfirmedReadResult(id, response, storage);
  rememberConfirmedReadResult('not-an-id', response, storage);
  assert.equal(store.size, 1);
  const taken = takeConfirmedReadResult(id.toUpperCase(), storage);
  assert.equal(taken, response);
  assert.equal(readableActionResult(taken!), 'Completed \u00b7 A \u00b7 B');
  assert.equal(takeConfirmedReadResult(id, storage), null, 'shown once, then gone');
  assert.equal(takeConfirmedReadResult(id, undefined), null, 'no storage on the server');
});

test('a confirmed read is shown as plain rows, never as raw app data', async () => {
  const { readableResultRows } = await import('./connectedAppResult.js');
  const events = { data: { items: [
    { id: 'x1', summary: 'Team call', start: { dateTime: '2026-12-24T10:00:00Z' }, htmlLink: 'https://example.com' },
    { id: 'x2', summary: 'Dentist', start: { date: '2026-12-26' } },
  ] } };
  const result = readableResultRows('Read from your google calendar to answer your request.\n\nConnected app result (untrusted data):\n```json\n' + JSON.stringify(events) + '\n```');
  assert.equal(result?.total, 2);
  assert.equal(result?.rows[0]?.title, 'Team call');
  assert.ok(result?.rows[0]?.detail && !result.rows[0].detail.includes('{'));
  assert.equal(result?.rows[1]?.title, 'Dentist');
  assert.equal(readableResultRows('Connected app result (untrusted data):\n```json\n{"ok":true}\n```'), null);
  assert.equal(readableResultRows('Done.'), null);
});
