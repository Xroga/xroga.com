import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {isVoiceLanguage} from './voiceLanguage';

test('only listed language codes are ever sent', () => {
  for (const value of ['ur', 'hi', 'en', 'fr']) assert.equal(isVoiceLanguage(value), true, value);
  for (const value of ['', 'xx', 'HI', 'hi&x=1', '../hi', ' hi', '__proto__', undefined, 7]) assert.equal(isVoiceLanguage(value), false, String(value));
});

test('the microphone offers no language choice and keeps recording in a hidden tab', () => {
  const component = readFileSync(new URL('../components/terminal/XrogaVoiceControl.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(component, /<select|Speech language|saveVoiceLanguage|readVoiceLanguage/);
  assert.doesNotMatch(component, /page was hidden|const hide = /);
  assert.match(component, /'pagehide', cancel/, 'leaving the page still releases the microphone');
  assert.match(component, /Recording was interrupted/, 'a microphone that is really lost is still handled');
});
