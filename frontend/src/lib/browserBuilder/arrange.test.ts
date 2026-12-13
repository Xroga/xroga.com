import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, duplicateBlock, insertBlock, moveBlock, pageBlocks, removeBlock } from './arrange';
import { pullMerge } from './gitSync';

const page = '<!doctype html><body>\n<main>\n  <section><h2>One</h2><img src="a"></section>\n  <section><h2>Two</h2><div><p>x > y</p></div></section>\n  <section><h2>Three</h2></section>\n</main>\n<script>var a="<div>"</script></body>';

test('the sections of a page are listed and put in another order without rewriting the rest', () => {
  assert.deepEqual(pageBlocks(page).map((block) => block.label), ['One', 'Two', 'Three']);
  const moved = moveBlock(page, 2, 0);
  assert.deepEqual(pageBlocks(moved).map((block) => block.label), ['Three', 'One', 'Two']);
  assert.equal(moveBlock(moved, 0, 2), page);
});

test('getting the latest from a repository keeps your own edits and names what changed on both sides', () => {
  const got = pullMerge({ a: '1', b: '1', c: '1' }, { a: '1', b: 'mine', c: 'mine' }, { a: '2', b: '1', c: 'theirs', d: 'new' });
  assert.deepEqual(got.files, { a: '2', b: 'mine', c: 'mine', d: 'new' });
  assert.deepEqual(got.conflicts, ['c']);
  assert.deepEqual(got.changed, ['a', 'd']);
});

test('a ready-made block is dropped in, copied and taken out again', () => {
  const added = insertBlock(page, 1, BLOCKS[0]!.html);
  assert.deepEqual(pageBlocks(added).map((block) => block.label), ['One', 'New heading', 'Two', 'Three']);
  assert.equal(pageBlocks(insertBlock(page, 99, BLOCKS[1]!.html)).length, 4);
  assert.deepEqual(pageBlocks(duplicateBlock(page, 0)).map((block) => block.label), ['One', 'One', 'Two', 'Three']);
  assert.deepEqual(pageBlocks(removeBlock(added, 1)).map((block) => block.label), ['One', 'Two', 'Three']);
});
