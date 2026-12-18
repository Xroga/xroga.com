import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installClipboardFallback } from './clipboardFallback';

function page(copies: boolean) {
  const log: string[] = [];
  let value = '';
  const field = { style: {}, setAttribute() {}, focus() {}, select() {}, remove() { log.push('removed'); }, set value(text: string) { value = text; } };
  const doc = { createElement: () => field, activeElement: null, body: { appendChild() {} },
    execCommand: () => { log.push('copied ' + value); return copies; } } as unknown as Document;
  return { doc, log };
}

test('a refused clipboard write still copies, and a working one is left alone', async () => {
  const refused = { writeText: async (_text: string) => { throw new Error('NotAllowedError'); } };
  const fallback = page(true);
  installClipboardFallback(refused, fallback.doc);
  installClipboardFallback(refused, fallback.doc);
  await refused.writeText('print(1)');
  assert.deepEqual(fallback.log, ['copied print(1)', 'removed']);

  const sent: string[] = [];
  const working = { writeText: async (text: string) => { sent.push(text); } };
  const unused = page(true);
  installClipboardFallback(working, unused.doc);
  await working.writeText('hello');
  assert.deepEqual([sent, unused.log], [['hello'], []]);
});

test('a copy that fails both ways is still reported as failed', async () => {
  const refused = { writeText: async (_text: string) => { throw new Error('NotAllowedError'); } };
  installClipboardFallback(refused, page(false).doc);
  await assert.rejects(refused.writeText('x'), /NotAllowedError/);
  installClipboardFallback(undefined, page(true).doc);
});
