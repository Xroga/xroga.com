import assert from 'node:assert/strict';
import test from 'node:test';
import { liveFilesFromWhole } from './liveFiles.js';

test('a file is named as soon as its opening line has arrived, once, from whole-text updates', () => {
  const said: string[] = [];
  const feed = liveFilesFromWhole((path) => said.push(path));
  feed('Here is the app.\n');
  assert.deepEqual(said, []);
  feed('Here is the app.\n```js path=server.js\nconst a');
  assert.deepEqual(said, ['server.js']);
  feed('Here is the app.\n```js path=server.js\nconst a = 1;\n```\n```css path=public/style.css\nbody{}');
  feed('Here is the app.\n```js path=server.js\nconst a = 1;\n```\n```css path=public/style.css\nbody{}\n```\n');
  assert.deepEqual(said, ['server.js', 'public/style.css']);
});
