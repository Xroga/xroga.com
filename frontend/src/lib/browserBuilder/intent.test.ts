import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndexNote, chooseEarlierBuild } from './intent';

test('what the model said decides whether an earlier build is changed, whatever the wording', () => {
  assert.equal(chooseEarlierBuild(['a', 'b'], 'new', undefined), undefined);
  assert.equal(chooseEarlierBuild(['a', 'b'], 'earlier', undefined), 'b');
  assert.equal(chooseEarlierBuild(['a', 'b'], undefined, undefined), 'b');
  assert.equal(chooseEarlierBuild([], 'earlier', undefined), undefined);
});

test('going back to an older build picks that build, not the newest', () => {
  assert.equal(chooseEarlierBuild(['a', 'b', 'c'], 'earlier', 1), 'a');
  assert.equal(chooseEarlierBuild(['a', 'b', 'c'], 'earlier', 9), 'c');
});

test('builds are numbered for the model only when there is a choice', () => {
  assert.equal(buildIndexNote(['a'], () => 'a shop'), undefined);
  assert.match(buildIndexNote(['a', 'b'], id => `build ${id}`)!, /1\. build a\n2\. build b/);
});
