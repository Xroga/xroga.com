import assert from 'node:assert/strict';
import test from 'node:test';
import { filesFor, keepFilesFor } from './connectFiles';

test('a request that waits for an app keeps its own files, and only the latest requests do', () => {
  const file = (name: string) => ({ url: `data:text/csv,${name}`, name, mimeType: 'text/csv' });
  keepFilesFor('Email the figures to Maria ', [file('sales.csv')]);
  keepFilesFor('no files', undefined);
  assert.equal(filesFor('Email the figures to Maria')?.[0]?.name, 'sales.csv');
  assert.equal(filesFor('no files'), undefined);
  assert.equal(filesFor('Email the figures to Omar'), undefined);
  for (const name of ['a', 'b', 'c']) keepFilesFor(name, [file(name)]);
  assert.equal(filesFor('Email the figures to Maria'), undefined);
  assert.equal(filesFor('c')?.[0]?.name, 'c');
});
