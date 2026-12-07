import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offeredDownloads } from './answerDownloads';

test('a table can become a spreadsheet whatever language asked for it', () => {
  assert.deepEqual(offeredDownloads('| फल | कीमत |\n| --- | --- |\n| सेब | 5 |\n'), ['xlsx', 'docx', 'pdf']);
});

test('ordinary answers get no download, however long or structured', () => {
  assert.deepEqual(offeredDownloads('## Plan\n\n' + 'Do the work carefully. '.repeat(12)), []);
  assert.deepEqual(offeredDownloads('A long explanation. '.repeat(40)), []);
  for (const short of ['Yes, that works.', '## Hi\n\nHello.', '']) assert.deepEqual(offeredDownloads(short), []);
});
