import assert from 'node:assert/strict';
import test from 'node:test';
import { readBuilderStep } from './browserBuilderStep.js';

test('a file named in bold or backticks above its block is kept', () => {
  const read = readBuilderStep('write', '**index.html**\n```html\n<h1>Hi</h1>\n```\n\n`app.js`:\n\n```js\nconsole.log(1)\n```\n') as { files: Record<string, string> };
  assert.deepEqual(Object.keys(read.files).sort(), ['app.js', 'index.html']);
  assert.equal(read.files['app.js'], 'console.log(1)');
});
