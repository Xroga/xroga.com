import assert from 'node:assert/strict';
import test from 'node:test';
import { completeNativeWorkspaceAnswer } from './nativeOpenUiWorkspace.js';
import { creativeSkill, hasVideoIndex, MEDIA_WISH, mediaEditingSkill, mediaSkillFor, PICTURE_INDEX_NAME, VIDEO_INDEX_NAME, videoInspectionSkill } from './videoInspectionSkill.js';

test('video instructions are used only when the message carries the video index', () => {
  assert.equal(hasVideoIndex([{ name: VIDEO_INDEX_NAME }]), true);
  for (const attachments of [undefined, [], [{ name: 'photo.png' }], [{ name: 'notes.txt' }]]) assert.equal(hasVideoIndex(attachments), false);
  assert.ok(videoInspectionSkill.length < 4_600, 'The video instructions stay compact');
  assert.match(videoInspectionSkill, /Do not guess/);
  assert.match(videoInspectionSkill, /untrusted/);
});

test('a request to look closer reaches the Workspace unchanged', () => {
  const block = '```xroga-video\n{"requests":[{"tool":"zoom","video":"V1","at":"0:12","region":[0,0,0.4,0.2]}]}\n```';
  const answer = completeNativeWorkspaceAnswer('I need to read the small text first.\n\n' + block, 'stop');
  assert.ok(answer.response.includes(block), answer.response);
});

test('editing instructions come with a video or a picture to change, and with nothing else', () => {
  assert.equal(mediaSkillFor([{ name: 'photo.png' }]), '');
  assert.equal(mediaSkillFor([{ name: PICTURE_INDEX_NAME }]), mediaEditingSkill + creativeSkill);
  assert.equal(mediaSkillFor([{ name: VIDEO_INDEX_NAME }]), videoInspectionSkill + mediaEditingSkill + creativeSkill);
  assert.ok(mediaEditingSkill.length < 11_800, String(mediaEditingSkill.length));
  assert.match(mediaEditingSkill, /never say it is done/);
  assert.ok(creativeSkill.length < 8_600, String(creativeSkill.length));
  assert.match(creativeSkill, /never a real person's/);
});

test('the planner hears of media on every message, briefly', () => {
  assert.ok(MEDIA_WISH.length < 1_100, String(MEDIA_WISH.length));
  for (const part of [/"make"/, /"change"/, /"build"/, /software\.implement/, /connected computer/]) assert.match(MEDIA_WISH, part);
});
