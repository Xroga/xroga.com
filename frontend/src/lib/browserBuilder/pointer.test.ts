import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { pickedNote, restyle, readPointer, withPointer, reword } from './pointer';
import { createRunner } from './runner';

test('the pointer script goes first in the page and parses as a script', () => {
  const page = withPointer('<!DOCTYPE html><html><head><script>boom()</script></head><body></body></html>', 'n1');
  assert.ok(page.indexOf('xrogaPoint') < page.indexOf('boom()'));
  const script = /<head><script>([\s\S]*?)<\/script>/.exec(page)![1]!;
  assert.doesNotThrow(() => new Script(script));
});

test('only this preview is heard, and what it sends is cut to size', () => {
  assert.equal(readPointer({ xrogaPointer: 'other', error: 'x' }, 'n1'), undefined);
  const read = readPointer({ xrogaPointer: 'n1', picked: { tag: 'button', text: ' Sign\n up ', selector: '#go', html: 'h'.repeat(5000) } }, 'n1')!;
  assert.equal(read.picked!.text, 'Sign up');
  assert.equal(read.picked!.html.length, 800);
  assert.match(pickedNote(read.picked!), /<button> reading “Sign up”[\s\S]*#go/);
});

test('what was pointed at goes with the next change to that build, once', async () => {
  const seen: Array<string | undefined> = [];
  const runner = createRunner(() => ({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }),
    async (_repository, given) => { seen.push(given?.material); throw new Error('stop here'); });
  runner.setOwner('a');
  runner.pick('11111111-1111-1111-1111-111111111111', 'NOTE');
  await runner.start('22222222-2222-2222-2222-222222222222', 'make it red');
  await runner.start('33333333-3333-3333-3333-333333333333', 'again');
  assert.deepEqual(seen, ['NOTE', undefined]);
});

test('a link to another page of the site is asked for, not followed', () => {
  assert.deepEqual(readPointer({ xrogaPointer: 'n1', go: 'about.html' }, 'n1'), { go: 'about.html' });
  assert.match(withPointer('<html><head></head><body class="x"></body></html>', 'n1'), /send\(\{go:/);
});

test('the words of one part are changed without the model, and only when there is no doubt which', () => {
  const files = { 'index.html': '<h1>\n  Fresh   bread </h1><p>Open</p><p>Open</p>', 'menu.html': '<h2>Cakes</h2>', 'xroga.test.js': '"<b>Cakes<"' };
  assert.equal(reword(files, 'index.html', 'Fresh bread', 'Warm <naan> & "tea"')!['index.html'], '<h1>\n  Warm &#60;naan&#62; &#38; &#34;tea&#34; </h1><p>Open</p><p>Open</p>');
  assert.equal(reword(files, 'index.html', 'Open', 'Shut'), undefined);
  assert.equal(reword(files, 'index.html', 'Cakes', 'Pies')!['menu.html'], '<h2>Pies</h2>');
  assert.equal(reword(files, 'index.html', 'Missing', 'x'), undefined);
});

test('a picked part is restyled in the page’s own stylesheet, and choosing again replaces the rule', () => {
  const files = { 'index.html': '<head><link rel="stylesheet" href="styles.css"></head><body><h1>Hi</h1></body>', 'styles.css': 'h1 { color: red; }\n' };
  const once = restyle(files, 'index.html', 'body > h1:nth-of-type(1)', { color: '#112233' })!;
  const twice = restyle(once, 'index.html', 'body > h1:nth-of-type(1)', { color: '#112233', size: '40px' })!;
  assert.match(twice['styles.css']!, /body > h1:nth-of-type\(1\) \{ color: #112233 !important; font-size: 40px !important; \}/);
  assert.equal(twice['styles.css']!.match(/chosen in the preview/g)!.length, 1);
  assert.match(restyle({ 'index.html': '<head></head>' }, 'index.html', '#go', { background: '#000000' })!['index.html']!, /<style data-chosen>[\s\S]*#go \{ background: #000000 !important; \}/);
  assert.equal(restyle(files, 'index.html', 'h1} body{display:none', { color: '#112233' }), undefined);
  assert.equal(restyle(files, 'index.html', '#go', { color: 'red;}' }), undefined);
});

test('a picture from the page is accepted only as a png data address with the right key', () => {
  assert.deepEqual(readPointer({ xrogaPointer: 'n', image: 'data:image/png;base64,AAAA' }, 'n'), { image: 'data:image/png;base64,AAAA' });
  assert.equal(readPointer({ xrogaPointer: 'x', image: 'data:image/png;base64,AAAA' }, 'n'), undefined);
  assert.equal(readPointer({ xrogaPointer: 'n', image: 'javascript:alert(1)' }, 'n'), undefined);
  assert.deepEqual(readPointer({ xrogaPointer: 'n', imageFailed: true }, 'n'), { imageFailed: true });
});
