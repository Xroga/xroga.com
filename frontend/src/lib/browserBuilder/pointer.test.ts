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

test('a request the page makes that fails or gets a server error is reported, and an ordinary missing item is not', async () => {
  const { runInNewContext } = await import('node:vm');
  const { withPointer } = await import('./pointer');
  const sent: Array<{ error?: string }> = [];
  const answer = { status: 200 };
  const context: Record<string, unknown> = {
    addEventListener: () => {}, parent: { postMessage: (message: { error?: string }) => sent.push(message) },
    fetch: (url: string) => (url.includes('down') ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ status: answer.status })),
  };
  context.window = context;
  const script = /<script>([\s\S]*?)<\/script>/.exec(withPointer('<head></head>', 'n1'))![1]!;
  runInNewContext(script, context);
  const call = context.fetch as (url: string) => Promise<unknown>;
  await assert.rejects(call('https://down.example.com/x'), /Failed to fetch/);
  assert.match(sent[0]!.error!, /A request this page makes failed: https:\/\/down\.example\.com\/x \(Failed to fetch\)/);
  answer.status = 404; await call('https://ok.example.com/missing');
  assert.equal(sent.length, 1);
  answer.status = 503; await call('https://ok.example.com/busy');
  assert.match(sent[1]!.error!, /answered with status 503/);
});

test('a service that answers 200 with a JSON failure that says it is deprecated is reported with its own words', async () => {
  const { runInNewContext } = await import('node:vm');
  const { withPointer } = await import('./pointer');
  const sent: Array<{ error?: string }> = [];
  const body = (value: unknown, status = 200) => ({ status, headers: { get: () => 'application/json' }, clone() { return { text: async () => JSON.stringify(value) }; } });
  const answers: Record<string, unknown> = {
    old: body({ success: false, data: null, errors: [{ message: 'This API version has been deprecated. Migrate to v5.' }] }),
    fine: body({ success: true, data: { name: 'Japan' } }),
    list: body([{ name: 'Japan' }]),
    missing: body({ success: false, message: 'Not found' }, 404),
  };
  const context: Record<string, unknown> = { addEventListener: () => {}, parent: { postMessage: (message: { error?: string }) => sent.push(message) }, fetch: (url: string) => Promise.resolve(answers[url]) };
  context.window = context;
  runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(withPointer('<head></head>', 'n2'))![1]!, context);
  const call = context.fetch as (url: string) => Promise<unknown>;
  for (const name of ['fine', 'list', 'missing', 'old']) await call(name);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(sent.length, 1);
  assert.match(sent[0]!.error!, /said: This API version has been deprecated\. Migrate to v5\./);
});
