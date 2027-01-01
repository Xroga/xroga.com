import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_ASSETS } from './helpersAssets';

const helper = new Function(`${XROGA_ASSETS.body}\nreturn { findAsset, libraryList };`)() as {
  findAsset: (words: string) => { id: string; pack: string; name: string; animated: boolean; blocky: boolean }[];
  libraryList: () => { pack: string; name: string }[];
  libraryList: () => { id: string; at: string }[];
};

test('the free model library is searched by words', () => {
  assert.ok(helper.libraryList().length > 9000);
  // Nothing is cut off or ranked away: every model whose pack or name holds the word comes back, with what tells them apart.
  const horses = helper.findAsset('horses');
  assert.equal(horses.length, helper.libraryList().filter((m) => `${m.pack} ${m.name}`.toLowerCase().includes('horse')).length);
  assert.equal(horses.find((m) => m.id === 'quaternius-ultimateanimatedanimals/horse')?.animated, true);
  assert.ok(helper.findAsset('sword').length > 12);
  assert.deepEqual(helper.findAsset('qqqqzzzz'), []);
});

test('every model in it has one address', () => {
  assert.ok(helper.libraryList().every((model) => /^[\w.-]+\/models\/[^\n]+$/.test(model.at) && !model.at.includes('undefined')));
});

test('a search for a thing does not bring back another thing that only holds its letters', () => {
  assert.deepEqual(helper.findAsset('shoe').filter((found) => /horseshoe/i.test(found.name)), []);
  assert.deepEqual(helper.findAsset('car').filter((found) => /carpet/i.test(found.name)), []);
  assert.ok(helper.findAsset('car').length > 0 && helper.findAsset('trees').length > 0);
});
