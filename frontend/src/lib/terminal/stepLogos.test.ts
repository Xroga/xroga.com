import assert from 'node:assert/strict';
import test from 'node:test';
import { appNamed, stepLogos } from './stepLogos';

test('a command shows the programs and sites it really used', () => {
  assert.deepEqual(stepLogos({ text: 'Ran it', command: 'git add . && npm test' }), ['git-scm.com', 'npmjs.com']);
  assert.deepEqual(stepLogos({ text: 'Read https://www.example.com/a' }), ['example.com']);
  assert.deepEqual(stepLogos({ text: 'Ran it', command: 'curl https://nas.local/x https://10.0.0.1/' }), []);
});

test('an app name earns its logo only on a step that worked in an app', () => {
  assert.deepEqual(stepLogos({ text: 'Opened WhatsApp', inApp: true }), ['whatsapp.com']);
  assert.deepEqual(stepLogos({ text: 'Wrote notes about WhatsApp' }), []);
});

test('a named app is named in the step', () => {
  assert.equal(appNamed('list my Supabase tables'), 'Supabase');
  assert.equal(appNamed('list my files'), undefined);
});
