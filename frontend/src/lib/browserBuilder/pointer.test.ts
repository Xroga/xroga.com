import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { readPointer, withPointer } from './pointer';

test('the pointer script goes first in the page and parses as a script', () => {
  const page = withPointer('<!DOCTYPE html><html><head><script>boom()</script></head><body></body></html>', 'n1');
  assert.ok(page.indexOf('xrogaPointer') < page.indexOf('boom()'));
  const script = /<head><script>([\s\S]*?)<\/script>/.exec(page)![1]!;
  assert.doesNotThrow(() => new Script(script));
});

test('only this preview is heard, and what it sends is cut to size', () => {
  assert.equal(readPointer({ xrogaPointer: 'other', error: 'x' }, 'n1'), undefined);
  const read = readPointer({ xrogaPointer: 'n1', error: 'e'.repeat(5000) }, 'n1')!;
  assert.equal(read.error!.length, 300);
});

test('a link to another page of the site is asked for, not followed', () => {
  assert.deepEqual(readPointer({ xrogaPointer: 'n1', go: 'about.html' }, 'n1'), { go: 'about.html' });
  assert.match(withPointer('<html><head></head><body class="x"></body></html>', 'n1'), /send\(\{go:/);
});

test('a picture from the page is accepted only as a png data address with the right key', () => {
  assert.deepEqual(readPointer({ xrogaPointer: 'n', image: 'data:image/png;base64,AAAA' }, 'n'), { image: 'data:image/png;base64,AAAA' });
  assert.equal(readPointer({ xrogaPointer: 'x', image: 'data:image/png;base64,AAAA' }, 'n'), undefined);
  assert.equal(readPointer({ xrogaPointer: 'n', image: 'javascript:alert(1)' }, 'n'), undefined);
  assert.deepEqual(readPointer({ xrogaPointer: 'n', imageFailed: true }, 'n'), { imageFailed: true });
});
