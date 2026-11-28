import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isChatAttachment, isVideoFile, MAX_CHAT_ATTACHMENTS, MAX_SEND_BYTES, pictureShare } from './chatUploads';

test('videos, pictures and documents are recognised and other files are not', () => {
  assert.equal(MAX_CHAT_ATTACHMENTS, 25);
  assert.equal(isVideoFile({ type: 'video/mp4', name: 'clip.mp4' }), true);
  assert.equal(isVideoFile({ type: '', name: 'clip.MOV' }), true);
  for (const name of ['a.png', 'a.pdf', 'a.docx', 'a.csv', 'a.md']) assert.equal(isChatAttachment({ type: '', name }), true, name);
  for (const name of ['a.exe', 'a.zip']) assert.equal(isChatAttachment({ type: 'application/octet-stream', name }), false, name);
});

test('twenty five pictures share the room one request has', () => {
  const picture = { type: 'image/png', size: 5_000_000 };
  const share = pictureShare(Array.from({ length: 25 }, () => picture));
  assert.ok(share >= 200_000 && share * 25 <= MAX_SEND_BYTES);
  assert.equal(pictureShare([picture, { type: 'application/pdf', size: 800_000 }]), MAX_SEND_BYTES - 800_000);
});
