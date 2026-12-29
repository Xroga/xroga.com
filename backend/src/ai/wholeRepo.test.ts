import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { WHOLE_ROOM, wholeRepository } from './wholeRepo.js';
import { readOpenSource } from './openSource.js';

const entry = (name: string, content: string | Buffer, kind = '0') => {
  const body = Buffer.from(content), head = Buffer.alloc(512);
  head.write(name, 0); head.write(body.length.toString(8).padStart(11, '0'), 124); head.write(kind, 156);
  return Buffer.concat([head, body, Buffer.alloc((512 - body.length % 512) % 512)]);
};
const archive = gzipSync(Buffer.concat([
  entry('tool-main/src/a.ts', 'export const a = 1;'),
  entry('tool-main/src/a.test.ts', 'testing'),
  entry('tool-main/README.md', 'How it works'),
  entry('tool-main/logo.png', Buffer.from([0, 1, 2])),
  entry('tool-main/.env', 'KEY=secret'),
  Buffer.alloc(1024),
]));
const seen: string[] = [];
const get = (async (address: string) => { seen.push(address); return address.includes('tar.gz') ? new Response(archive) : new Response('', { status: 404 }); }) as unknown as typeof fetch;

test('a whole repository is read at once, guides first, without pictures or secrets', async () => {
  const text = await readOpenSource(['all a/tool'], get);
  assert.ok(seen.includes('https://codeload.github.com/a/tool/tar.gz/HEAD'));
  assert.match(text, /3 of its 3 text files are below in full, which is all of them/);
  assert.ok(text.indexOf('--- README.md ---') < text.indexOf('--- src/a.ts ---'));
  assert.ok(text.indexOf('--- src/a.ts ---') < text.indexOf('--- src/a.test.ts ---'));
  assert.doesNotMatch(text, /KEY=secret|logo\.png ---/);
});

test('an archive that states no length is stopped while it arrives', async () => {
  let sent = 0;
  const endless = (async () => new Response(new ReadableStream({ pull: (out) => { sent += 1; out.enqueue(new Uint8Array(1_000_000)); } }))) as unknown as typeof fetch;
  assert.match(await wholeRepository(endless, 'https://github.com/a/b', 'a/b'), /too large/);
  assert.ok(sent < 70);
});

test('what does not fit is named', async () => {
  const room = WHOLE_ROOM.text;
  WHOLE_ROOM.text = 15;
  try { assert.match(await wholeRepository(get, 'https://x/tar.gz', 'a/tool'), /open these folders or files next: .*src\/a\.ts/); }
  finally { WHOLE_ROOM.text = room; }
});
