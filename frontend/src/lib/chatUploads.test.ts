import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { isAudioFile, isChatAttachment, isVideoFile, MAX_CHAT_ATTACHMENTS, MAX_SEND_BYTES, pictureShare } from './chatUploads';

test('videos, pictures and documents are recognised and other files are not', () => {
  assert.equal(MAX_CHAT_ATTACHMENTS, 25);
  assert.equal(isVideoFile({ type: 'video/mp4', name: 'clip.mp4' }), true);
  assert.equal(isVideoFile({ type: '', name: 'clip.MOV' }), true);
  for (const name of ['a.png', 'a.pdf', 'a.docx', 'a.csv', 'a.md', 'a.xlsx', 'a.tsv', 'a.pptx', 'a.jsonl']) assert.equal(isChatAttachment({ type: '', name }), true, name);
  for (const name of ['a.zip', 'app.py', 'App.tsx', 'main.go', 'schema.sql']) assert.equal(isChatAttachment({ type: 'application/octet-stream', name }), true, name);
  for (const name of ['a.exe', 'a.dll', 'a.iso']) assert.equal(isChatAttachment({ type: 'application/octet-stream', name }), false, name);
});

test('twenty five pictures share the room one request has', () => {
  const picture = { type: 'image/png', size: 5_000_000 };
  const share = pictureShare(Array.from({ length: 25 }, () => picture));
  assert.ok(share >= 200_000 && share * 25 <= MAX_SEND_BYTES);
  assert.equal(pictureShare([picture, { type: 'application/pdf', size: 800_000 }]), MAX_SEND_BYTES - 800_000);
});

test('a large table is sent whole, packed, and never cut to its start', async () => {
  const { packedTable } = await import('./documents');
  const { gunzipSync } = await import('node:zlib');
  const text = 'n,word\n' + Array.from({ length: 200_000 }, (_, n) => `${n},word`).join('\n');
  const packed = await packedTable(new File([text], 'big.csv', { type: 'text/csv' }), 12_000_000);
  assert.equal(packed!.name, 'big.csv');
  assert.ok(packed!.size < text.length / 2);
  assert.equal(gunzipSync(Buffer.from(await packed!.arrayBuffer())).toString(), text);
  assert.equal(await packedTable(new File([text], 'big.csv'), 100), undefined);
  assert.equal(await packedTable(new File(['words'], 'notes.txt'), 1_000), undefined);
});

test('every kind of file the picker offers is taken in', () => {
  const offered = /accept="(image\/[^"]+)"/.exec(readFileSync(new URL('../components/terminal/TerminalChatBar.tsx', import.meta.url), 'utf8'))![1]!.split(',').filter(one => one.startsWith('.'));
  assert.ok(offered.length > 50);
  const dropped = offered.map(end => ({ type: '', name: 'file' + end })).filter(file => !isChatAttachment(file) && !isVideoFile(file) && !isAudioFile(file)).map(file => file.name);
  assert.deepEqual(dropped, []);
});
