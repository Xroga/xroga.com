import test from 'node:test';
import assert from 'node:assert/strict';
import { liveContent } from './liveFiles.js';

test('each file is passed on as written, in new parts only', () => {
  const got: Array<[string, string]> = [];
  const feed = liveContent((path, add) => got.push([path, add]));
  feed('Here you go.\n```html path=index.html\n<h1>Tip</h1>\n<p>ba');
  feed('Here you go.\n```html path=index.html\n<h1>Tip</h1>\n<p>bar</p>\n```\n```css path=styles.css\nbody{margin:0}\n');
  feed('Here you go.\n```html path=index.html\n<h1>Tip</h1>\n<p>bar</p>\n```\n```css path=styles.css\nbody{margin:0}\na{color:red}\n```\n');
  const joined = (name: string) => got.filter(([path]) => path === name).map(([, add]) => add).join('');
  assert.equal(joined('index.html'), '<h1>Tip</h1>\n<p>bar</p>\n');
  assert.equal(joined('styles.css'), 'body{margin:0}\na{color:red}\n');
});
