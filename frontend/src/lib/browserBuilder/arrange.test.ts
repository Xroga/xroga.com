import assert from 'node:assert/strict';
import test from 'node:test';
import { arrange } from './arrange';

const page = '<!DOCTYPE html><html><head><title><b></title></head><body>\n<h1 id="t">A</h1>\n<p>B</p>\n<ul><li>one<li>two</ul>\n<script>if (a < b) "<p>"</script></body></html>';
const files = { 'index.html': page };
const body = (next?: Record<string, string>) => /<body>([\s\S]*)<\/body>/.exec(next!['index.html']!)![1]!.replace(/<script>[\s\S]*<\/script>/, '').replace(/\s+/g, '');
const p = 'body > p:nth-of-type(1)';

test('a part is moved, copied, added, removed and dropped without touching the rest', () => {
  assert.equal(body(arrange(files, 'index.html', p, { do: 'up' })), '<p>B</p><h1id="t">A</h1><ul><li>one<li>two</ul>');
  assert.match(body(arrange(files, 'index.html', p, { do: 'down' })), /^<h1id="t">A<\/h1><ul>.*<\/ul><p>B<\/p>$/);
  assert.equal(body(arrange(files, 'index.html', '#t', { do: 'copy' })), '<h1id="t">A</h1><h1>A</h1><p>B</p><ul><li>one<li>two</ul>');
  assert.match(body(arrange(files, 'index.html', p, { do: 'add', what: 'Button' })), /<p>B<\/p><buttontype="button">Newbutton<\/button>/);
  assert.equal(body(arrange(files, 'index.html', p, { do: 'delete' })), '<h1id="t">A</h1><ul><li>one<li>two</ul>');
  assert.match(body(arrange(files, 'index.html', 'body > ul:nth-of-type(1) > li:nth-of-type(2)', { do: 'drop', onto: '#t', after: false })), /^<li>two<h1id="t">/);
  assert.match(body(arrange(files, 'index.html', '#t', { do: 'drop', onto: p, after: true })), /^<p>B<\/p><h1id="t">A<\/h1>/);
});

test('nothing changes for a part that is not in the source, or for one dropped into itself', () => {
  assert.equal(arrange(files, 'index.html', 'body > div:nth-of-type(1)', { do: 'delete' }), undefined);
  assert.equal(arrange(files, 'index.html', 'body > ul:nth-of-type(1)', { do: 'drop', onto: 'body > ul:nth-of-type(1) > li:nth-of-type(1)', after: true }), undefined);
});
