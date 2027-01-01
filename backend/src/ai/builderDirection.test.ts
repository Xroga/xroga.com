import assert from 'node:assert/strict';
import test from 'node:test';
import { designDirection } from './designDirection.js';

test('the same words give the same direction, and different builds are spread widely', () => {
  assert.equal(designDirection('a bakery site'), designDirection('a bakery site'));
  assert.match(designDirection('a bakery site', true), /layout: .*motion: .*depth: /);
  assert.doesNotMatch(designDirection('a bakery site', true), /calm/);
  assert.ok(new Set(Array.from({ length: 200 }, (_, i) => designDirection(`person-${i}\na bakery site`, true))).size > 190);
  const all = new Set(Array.from({ length: 200 }, (_, i) => designDirection(`a bakery site ${i}`)));
  assert.ok(all.size > 190, `${all.size}`);
});
