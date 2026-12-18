import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveFiles } from '../../../../backend/src/ai/liveFiles';

test('each file is named once, as its fence arrives in pieces', () => {
  const said: string[] = [];
  const hear = liveFiles((path) => said.push(path));
  for (const piece of ['Here.\n```ht', 'ml path=index.html\n<p>path=no.txt</p>\n```\n```css path="a.css"', '\nb{}\n```\n```html path=index.html\n']) hear(piece);
  assert.deepEqual(said, ['index.html', 'a.css']);
});
