import assert from 'node:assert/strict';
import test from 'node:test';
import { spoken } from './phonemes.js';

test('Hindi drops the unwritten vowel where a speaker does and keeps it where they do', () => {
  assert.equal(spoken('कमल', 'h'), 'kəməl');
  assert.equal(spoken('लड़का', 'h'), 'ləɽkaː');
  assert.equal(spoken('नमस्ते।', 'h'), 'nəməsteː.');
  assert.equal(spoken('हिंदी', 'h'), 'hɪndiː');
  assert.equal(spoken('ज़रूरत', 'h'), 'zəɾuːɾət');
});

test('Spanish and Italian read their soft and joined letters', () => {
  assert.equal(spoken('¿Qué hacer, guerrero?', 'e'), 'kˈe aseɾ, ɡereɾo?');
  assert.equal(spoken('ciao ragazzi, gli gnocchi', 'i'), 'ʧao ɾaɡatstsi, ʎi ɲokki');
  assert.throws(() => spoken('hallo', 'x'), /No pronunciation/);
});
