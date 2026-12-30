import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_ASSETS } from './helpersAssets';

const helper = new Function(`${XROGA_ASSETS.body}\nreturn { findAsset, libraryList };`)() as {
  findAsset: (words: string, most?: number) => { id: string; pack: string; name: string }[];
  libraryList: () => { id: string; at: string }[];
};

test('the free model library is searched by words', () => {
  assert.ok(helper.libraryList().length > 9000);
  assert.equal(helper.findAsset('horse')[0].id, 'quaternius-ultimateanimatedanimals/horse');
  assert.ok(helper.findAsset('sword', 20).length > 3);
  assert.deepEqual(helper.findAsset('qqqqzzzz'), []);
});

test('every model in it has one address', () => {
  assert.ok(helper.libraryList().every((model) => /^[\w.-]+\/models\/[^\n]+$/.test(model.at) && !model.at.includes('undefined')));
});
