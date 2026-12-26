import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openMcpAnswer } from './mcpAnswer.js';
import { nextPage } from './resultData.js';

const text = (value: unknown) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) });

test('the same data given twice is told once, whatever the order of its fields', () => {
  assert.deepEqual(openMcpAnswer({ content: [text({ b: 1, a: [2] })], structuredContent: { a: [2], b: 1 }, isError: false }), { data: { a: [2], b: 1 }, files: [] });
  assert.deepEqual(openMcpAnswer({ content: [text('[1,2]')], structuredContent: { result: [1, 2] } })!.data, [1, 2]);
  assert.deepEqual(openMcpAnswer({ content: [text('Three were hidden.')], structuredContent: { rows: [1] } })!.data, { result: { rows: [1] }, text: 'Three were hidden.' });
});

test('a list inside a text is a list again, so its next page is found', () => {
  const opened = openMcpAnswer({ data: { content: [text({ items: [{ id: 1 }], next_cursor: 'abc' })] } })!;
  assert.deepEqual(nextPage({ properties: { cursor: { type: 'string' } } }, {}, opened.data), { cursor: 'abc' });
});

test('a failed tool is a failure with its reason', () => {
  assert.equal(openMcpAnswer({ content: [text('Unknown project 7')], isError: true })!.failed, 'Unknown project 7');
  assert.ok(openMcpAnswer({ content: [], isError: true })!.failed);
});

test('pictures and files stand apart and links stay', () => {
  const bytes = Buffer.from('hello').toString('base64');
  const opened = openMcpAnswer({ content: [text('Here it is.'), { type: 'image', data: bytes, mimeType: 'image/png' }, { type: 'resource', resource: { uri: 'files://x/report.pdf?a=1', mimeType: 'application/pdf', blob: bytes } },
    { type: 'resource', resource: { uri: 'files://x/note', text: 'A note' } }, { type: 'resource_link', uri: 'https://x.example/a', name: 'A' }] })!;
  assert.deepEqual(opened.files.map((one) => [one.name, one.mimeType, one.bytes.toString()]), [['image-1.png', 'image/png', 'hello'], ['report.pdf', 'application/pdf', 'hello']]);
  assert.deepEqual(opened.data, { result: ['Here it is.', 'A note'], links: [{ uri: 'https://x.example/a', name: 'A' }] });
  assert.doesNotMatch(JSON.stringify(opened.data), new RegExp(bytes));
});

test('an answer of an ordinary app is left as it is', () => {
  for (const one of [undefined, [], { content: 'a mail' }, { content: [], id: 1 }, { content: [{ type: 'paragraph' }] }, { content: [text('x')], id: 'page' }, { content: [] }]) assert.equal(openMcpAnswer(one), undefined);
});
