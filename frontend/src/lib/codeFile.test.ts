import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeFile } from './codeFile';

test('a block is saved under its own kind of file with the exact content', () => {
  assert.deepEqual(codeFile('a,b\n1,2', 'CSV'), { name: 'xroga-file.csv', type: 'text/plain;charset=utf-8', content: '\ufeffa,b\n1,2\n' });
  assert.equal(codeFile('print(1)', 'python').name, 'xroga-file.py');
  for (const language of [undefined, '', '../../etc', 'constructor', 'unknown']) assert.equal(codeFile('x', language).name, 'xroga-file.txt', String(language));
});
