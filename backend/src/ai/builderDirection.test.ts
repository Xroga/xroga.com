import assert from 'node:assert/strict';
import test from 'node:test';
import { designDirection } from './designDirection.js';

test('the same words give the same direction, and different builds are spread widely', () => {
  assert.equal(designDirection('a bakery site'), designDirection('a bakery site'));
  assert.doesNotMatch(designDirection('a bakery site', true), /layout:|motion:/);
  const all = new Set(Array.from({ length: 200 }, (_, i) => designDirection(`a bakery site ${i}`)));
  assert.ok(all.size > 190, `${all.size}`);
});
