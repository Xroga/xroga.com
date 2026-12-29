import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainFields, plainName, plainValues } from './plainData';

test('technical names read as words', () => {
  assert.equal(plainName('spreadsheetId'), 'Spreadsheet ID');
  assert.equal(plainName('VALUE_INPUT_OPTION'), 'Value input option');
  assert.equal(plainName('user_ids'), 'User IDs');
});

test('what an action needs is listed in plain words, needed things first', () => {
  assert.deepEqual(plainFields({ type: 'object', required: ['values'], properties: {
    dry_run: { type: 'boolean' }, mode: { type: 'string', enum: ['RAW', 'USER_ENTERED'] },
    values: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: ' Rows to add. ' }, note: { anyOf: [{ type: 'null' }, { type: 'integer' }] },
  } }), [
    { name: 'Values', kind: 'List of lists', required: true, about: 'Rows to add.' }, { name: 'Dry run', kind: 'Yes or no', required: false },
    { name: 'Mode', kind: 'Text', required: false, choices: ['RAW', 'USER_ENTERED'] }, { name: 'Note', kind: 'Whole number', required: false },
  ]);
  assert.deepEqual(plainFields(undefined), []);
});

test('every value that will be sent is shown, however deep, and none is dropped', () => {
  assert.deepEqual(plainValues({ sheetId: 'abc', rows: [['Ali', 3], ['Sara', 0]], options: { notify: false, tags: [], extra: {}, note: '' } }), [
    { name: 'Sheet ID', value: 'abc' }, { name: 'Rows 1', value: 'Ali, 3' }, { name: 'Rows 2', value: 'Sara, 0' },
    { name: 'Options › Notify', value: 'No' }, { name: 'Options › Tags', value: 'Empty list' }, { name: 'Options › Extra', value: 'Nothing' }, { name: 'Options › Note', value: 'Empty' },
  ]);
});
