import test from 'node:test';
import assert from 'node:assert/strict';
import { findSkills } from './skillLibrary.js';
import { currentPublicProductTruth } from './universal/productTruth.js';

test('chat is told a public repository needs nothing connected, and that published skills exist', () => {
  const truth = currentPublicProductTruth();
  assert.match(truth, /public GitHub or GitLab repository can be read here .* with nothing to connect/);
  assert.match(truth, /library of hundreds of published skills/);
  // No fixed count: the list grows and shrinks.
  assert.doesNotMatch(truth, /\b9\d\d skills/);
});

test('Graphify is found by its name, so it can be opened where code is mapped', () => {
  assert.equal(findSkills('graphify')[0]?.place, 'Graphify-Labs/graphify/skills/graphify');
});
