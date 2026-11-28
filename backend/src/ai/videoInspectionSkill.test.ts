import assert from 'node:assert/strict';
import test from 'node:test';
import { completeNativeWorkspaceAnswer } from './nativeOpenUiWorkspace.js';
import { hasVideoIndex, VIDEO_INDEX_NAME, videoInspectionSkill } from './videoInspectionSkill.js';

test('video instructions are used only when the message carries the video index', () => {
  assert.equal(hasVideoIndex([{ name: VIDEO_INDEX_NAME }]), true);
  for (const attachments of [undefined, [], [{ name: 'photo.png' }], [{ name: 'notes.txt' }]]) assert.equal(hasVideoIndex(attachments), false);
  assert.ok(videoInspectionSkill.length < 4_000, 'The video instructions stay compact');
  assert.match(videoInspectionSkill, /Do not guess/);
  assert.match(videoInspectionSkill, /untrusted/);
});

test('a request to look closer reaches the Workspace unchanged', () => {
  const block = '```xroga-video\n{"requests":[{"tool":"zoom","video":"V1","at":"0:12","region":[0,0,0.4,0.2]}]}\n```';
  const answer = completeNativeWorkspaceAnswer('I need to read the small text first.\n\n' + block, 'stop');
  assert.ok(answer.response.includes(block), answer.response);
});
