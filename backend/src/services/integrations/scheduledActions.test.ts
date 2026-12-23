import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fieldsIn, fillFields, openDestination, parseAction } from './scheduledActions.js';
import { nextRunAfter, parseRepeat, parseSources } from './scheduledPrompts.js';

test('only the text of a run is filled in, and a formula in a sheet stays text', () => {
  const row = { spreadsheet_id: 'abc', values: [['{{date}}', '{{ price }}', 'fixed']] };
  assert.deepEqual(fieldsIn(row), ['date', 'price']);
  assert.deepEqual(fillFields(row, { date: '23 Dec', price: '=IMPORTXML("x")' }, true), { spreadsheet_id: 'abc', values: [['23 Dec', '\'=IMPORTXML("x")', 'fixed']] });
  assert.deepEqual(fillFields({ text: '{{news}}' }, { news: '@team hello' }), { text: '@team hello' });
  const cell = (text: string) => fillFields('{{v}}', { v: text }, true);
  for (const formula of ['=1+1', ' =1+1', '\t=1+1', '\u0000@SUM(A1)', '-1+cmd()', '+HYPERLINK("x")', '-A1']) assert.equal(cell(formula), `'${formula}`);
  for (const plain of ['-5', '-1,250.50', '+3 %', '12', 'up - then down']) assert.equal(cell(plain), plain);
  // Text that itself looks like a place to fill in is not filled in again.
  assert.deepEqual(fillFields({ text: '{{a}}' }, { a: '{{b}}', b: 'secret' }), { text: '{{b}}' });
});

test('where it goes is never left for a run to decide', () => {
  for (const open of [{ to: '{{person}}' }, { recipient_email: '{{x}}' }, { channelId: '{{x}}' }, { message: { recipients: ['a@b.co', '{{x}}'] } }, { to: { value: '{{x}}' } }, { webhook_url: 'https://{{x}}' }, { '{{x}}': 1 },
    { to_number: '{{x}}' }, { toAddressLine: '{{x}}' }, { headers: [{ name: 'To', value: '{{x}}' }] }, { message: { to: { name: '{{x}}' } } }, { path: '/{{x}}' }, { anything_new: '{{x}}' }]) {
    assert.ok(openDestination(open), JSON.stringify(open));
  }
  for (const fixed of [{ to: 'a@b.co', body: '{{news}}', subject: 'Prices {{date}}' }, { spreadsheet_id: '1', values: [['{{price}}']] }, { channel: 'C1', markdown_text: '{{news}}' },
    { page_id: 'p', children: [{ to_do: { rich_text: [{ text: { content: '{{task}}' } }] } }] }, { fields: { Price: '{{price}}' } }]) {
    assert.equal(openDestination(fixed), null, JSON.stringify(fixed));
  }
});

test('a saved action is read back whole or not at all, and a task may run every minute', () => {
  const action = { request: 'r', app: 'googlesheets', toolSlug: 'GOOGLESHEETS_VALUES_APPEND', arguments: { a: 1 }, summary: 's' };
  assert.deepEqual(parseAction(JSON.stringify(action)), action);
  assert.equal(parseAction('{"request":"r"}'), null);
  assert.equal(parseSources([{ kind: 'do', value: 'not json' }, { kind: 'do', value: JSON.stringify(action) }, { kind: 'page', value: 'x.com' }]).length, 2);
  const everyMinute = parseRepeat({ kind: 'every', minutes: 1 });
  assert.equal(nextRunAfter(everyMinute, 'UTC', 0), 60_000);
});
