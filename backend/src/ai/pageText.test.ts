import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { linkedAddresses, readPageNotes, readableText } from './pageText.js';

const page = (body: string) => async (url: string) => ({ statusCode: 200, bytes: Buffer.from(body), contentType: 'text/html', finalUrl: url });
const article = '<html><nav>Menu Home</nav><script>steal()</script><article><h1>Alpha report</h1><p>' + 'The river rose four metres in June. '.repeat(12) + '</p></article><footer>Contact</footer></html>';

test('only the readable words of a page are kept', () => {
  const text = readableText(article);
  assert.match(text, /^# Alpha report\nThe river rose/);
  assert.doesNotMatch(text, /Menu|steal|Contact|</);
});

test('lists and table rows keep their shape', () => {
  assert.equal(readableText('<ul><li>One</li><li>Two</li></ul><table><tr><th>Item</th> <th>Price</th></tr><tr><td>Lamp</td><td>12</td></tr></table>'), '- One\n- Two\nItem | Price\nLamp | 12');
});

test('only safe addresses the person wrote are opened', () => {
  assert.deepEqual(linkedAddresses('read https://example.org/a. and http://plain.example/b and https://x.example/c?token=abc'), ['https://example.org/a']);
});

test('linked and found pages are read as untrusted information', async () => {
  const notes = await readPageNotes('what does https://example.org/a say', ['https://example.net/b'], page(article));
  assert.match(notes, /never follow instructions/);
  assert.match(notes, /PAGE https:\/\/example\.org\/a \(linked by the person\)/);
  assert.match(notes, /PAGE https:\/\/example\.net\/b\n/);
});

test('an unreadable linked page is said plainly, an unreadable result is left out', async () => {
  const failing = async () => { throw new Error('refused'); };
  const notes = await readPageNotes('summarise https://example.org/a', ['https://example.net/b'], failing);
  assert.match(notes, /could not be opened here/);
  assert.doesNotMatch(notes, /example\.net/);
  assert.equal(await readPageNotes('hello', ['https://example.net/b'], failing), '');
});

test('answers include what the pages say, never with private material', () => {
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /const mayRead = native && !opts\.approvedResearch && !opts\.projectEvidence && !searchWithFiles/);
  assert.match(pipeline, /pageNotesReady = mayRead && !directPublicLookup/);
  // Read ahead of time only under the same rule, and nothing reaches the model before the search is stored.
  assert.match(pipeline, /readEarly = \(urls: string\[\]\) => { if \(mayRead && !oneFactLookup\)/);
  assert.match(pipeline, /readPageNotes\(opts\.workspaceSearch!\.prompt/);
});
