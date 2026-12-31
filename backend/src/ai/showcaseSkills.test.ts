import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showcaseSkills } from './builderSkills.js';

test('a request for an expensive looking site always gets the showcase method', () => {
  for (const asked of ['Build a luxury car showroom website. Make it cinematic, with a 3D car that comes out of the hero.',
    'a premium watch landing page', 'make a website for my brand, immersive and high-end', 'car showroom']) assert.ok(showcaseSkills(asked).includes('cinematic-showcase'), asked);
});

test('ordinary work does not', () => {
  for (const asked of ['a todo list app', 'explain cinematic lighting', 'a snake game']) assert.deepEqual(showcaseSkills(asked), [], asked);
});

test('any website gets the award website method, in whatever language it is asked', () => {
  for (const asked of ['a website for my bakery', 'meri dukan ke liye ek website banao', 'मेरे लिए एक वेबसाइट बनाओ', 'portfolio for a photographer']) assert.deepEqual(showcaseSkills(asked), ['award-website'], asked);
});
