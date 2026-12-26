import assert from 'node:assert/strict';
import test from 'node:test';
import { ASSET_LIST, EDIT_SKILL, MEDIA_SKILL, PIECE, assetPlaces, mediaSkills, placeable, readAssetList, withAssets, type AssetWish, type MadeAsset } from './assets';
import { newBuildSession, runBuild } from './loop';
import { TABLE_FILE, withoutRows } from './modelSteps';

const list = (...requests: unknown[]) => JSON.stringify({ requests });
const image = (size = 50): MadeAsset => ({ bytes: new Uint8Array(size).fill(7), type: 'image/webp', name: 'hero.png', width: 10, height: 10 });
const maker = (result: (wish: AssetWish) => MadeAsset | string) => {
  const asked: string[] = [];
  return { asked, make: async (wishes: AssetWish[]) => { asked.push(...wishes.map((one) => one.key)); return new Map(wishes.map((one) => [one.key, result(one)])); } };
};
const page = { 'index.html': '<!doctype html><script src="xroga-asset-hero.js"></script><img data-asset="hero" alt="Bread">', [ASSET_LIST]: list({ name: 'hero.png', tool: 'design', w: 1 }) };

test('a page gets its picture, and it is not made again until its entry changes', async () => {
  const { asked, make } = maker(() => image());
  const first = await withAssets(page, make);
  assert.deepEqual(first.failures, []);
  assert.match(first.files['xroga-asset-hero.js']!, /data-asset="hero"/);
  const again = await withAssets(first.files, make);
  assert.equal(again.files, first.files);
  assert.deepEqual(asked, ['hero']);
  await withAssets({ ...first.files, [ASSET_LIST]: list({ name: 'hero.png', tool: 'design', w: 2 }) }, make);
  assert.deepEqual(asked, ['hero', 'hero']);
});

test('the page script really gives the element its picture', async () => {
  const { files } = await withAssets(page, maker(() => image(3)).make);
  const element = { tagName: 'IMG', src: '' }, window: Record<string, unknown> = {};
  new Function('window', 'document', files['xroga-asset-hero.js']!)(window, { readyState: 'complete', querySelectorAll: () => [element] });
  assert.equal(element.src, 'data:image/webp;base64,BwcH');
});

test('a large video is split, joined again in order, and pieces go when it gets smaller', async () => {
  const bytes = Uint8Array.from({ length: PIECE }, (_, i) => i % 251);
  const film = { bytes, type: 'video/mp4', name: 'clip.mp4', seconds: 5 };
  const site = { 'a/index.html': '<script defer src="./xroga-asset-clip.js"></script>', [ASSET_LIST]: list({ name: 'clip.mp4', tool: 'edit' }) };
  const { files, failures } = await withAssets(site, maker(() => film).make);
  assert.deepEqual(failures, []);
  assert.match(files['a/index.html']!, /xroga-asset-clip_2\.js"><\/script>\s*<script defer src="\.\/xroga-asset-clip\.js"/);
  for (const [path, body] of Object.entries(files)) assert.ok(body.length < 400_000, path);
  const window: Record<string, unknown> = {};
  let blob: Blob | undefined;
  const run = (path: string) => new Function('window', 'document', 'URL', files[path]!)(window, { readyState: 'complete', querySelectorAll: () => [] }, { createObjectURL: (one: Blob) => { blob = one; return 'blob:x'; } });
  run('a/xroga-asset-clip_2.js'); run('a/xroga-asset-clip.js');
  assert.deepEqual(new Uint8Array(await blob!.arrayBuffer()), bytes);
  const small = await withAssets({ ...files, [ASSET_LIST]: list({ name: 'clip.mp4', tool: 'edit', x: 1 }) }, maker(() => ({ ...film, bytes: bytes.slice(0, 9) })).make);
  assert.equal(small.files['a/xroga-asset-clip_2.js'], undefined);
  assert.doesNotMatch(small.files['a/index.html']!, /clip_2/);
});

test('React code imports it as a module, wherever the file lies', async () => {
  const files = { 'src/App.tsx': "import hero from './media/xroga-asset-hero.js';\nimport b from '@/media/xroga-asset-photo-2';", [ASSET_LIST]: list({ name: 'hero.png', tool: 'design' }, { name: 'photo-2.png', from: 'P1' }) };
  assert.deepEqual([...assetPlaces(files).values()].flat().map((one) => one.path), ['src/media/xroga-asset-hero.js', 'src/media/xroga-asset-photo-2.js']);
  const made = await withAssets(files, maker(() => image(3)).make);
  const loaded = await import('data:text/javascript,' + encodeURIComponent(made.files['src/media/xroga-asset-hero.js']!));
  assert.equal(loaded.default, 'data:image/webp;base64,BwcH');
});

test('what cannot be made is said and never replaced by a stand-in', async () => {
  const failed = await withAssets(page, maker(() => 'P9 is no longer open').make);
  assert.match(failed.failures[0]!, /hero\.png.*P9 is no longer open/);
  assert.equal(failed.files['xroga-asset-hero.js'], undefined);
  const none = await withAssets({ 'index.html': page['index.html'] }, maker(() => image()).make);
  assert.match(none.failures[0]!, /no entry named “hero”/);
  assert.match((await withAssets(page, maker(() => image(3_000_000)).make)).failures[0]!, /holds media files up to/);
  assert.match(readAssetList('{').problems[0]!, /not valid JSON/);
  assert.equal(readAssetList(list({ name: 'a.png' }, { name: 'A.jpg' })).problems.length, 1);
});

test('an asset made from another is remade with it', async () => {
  const { asked, make } = maker(() => image());
  const files = { 'index.html': '<script src="xroga-asset-clip.js"></script>', [ASSET_LIST]: list({ name: 'intro.m4a', tool: 'speak', text: 'a' }, { name: 'clip.mp4', tool: 'edit', music: { video: '@intro.m4a' } }) };
  const first = await withAssets(files, make);
  assert.deepEqual(asked, ['intro', 'clip']);
  await withAssets({ ...first.files, [ASSET_LIST]: first.files[ASSET_LIST]!.replace('"a"', '"b"') }, make);
  assert.deepEqual(asked, ['intro', 'clip', 'intro', 'clip']);
});

test('the model is shown one line of an asset, never its bytes', async () => {
  const { files } = await withAssets(page, maker(() => image(90_000)).make);
  assert.ok(TABLE_FILE.test('xroga-asset-hero.js') && TABLE_FILE.test('src/xroga-asset-hero_2.js'));
  assert.ok(withoutRows(files)['xroga-asset-hero.js']!.length < 600);
});

test('only a request with media carries the guidance, and only then are the chat files named', () => {
  const cards = [{ name: 'logo.png', type: 'image/png', pictureId: 'P1' }, { name: 'tour.mp4', type: 'video/mp4', videoId: 'V2', seconds: 12 }];
  assert.equal(placeable(cards, 'fix the total in the invoice'), '');
  assert.match(placeable(cards, 'put my logo in the header'), /P1 “logo\.png”; V2 “tour\.mp4”, 12 seconds/);
  assert.match(placeable([], 'make this into a site', [cards[0]!]), /P1/);
  for (const plain of ['build a todo app', 'make a calculator', 'add a dark mode', 'write an invoice app with GST']) assert.deepEqual(mediaSkills(plain, undefined), [], plain);
  assert.deepEqual(mediaSkills('build a bakery site with a hero photo', undefined), [MEDIA_SKILL]);
  assert.deepEqual(mediaSkills('मेरी दुकान की वेबसाइट बनाओ, फोटो के साथ', undefined), [MEDIA_SKILL]);
  assert.deepEqual(mediaSkills('add a background video to the site', undefined), [MEDIA_SKILL, EDIT_SKILL]);
  assert.deepEqual(mediaSkills('use this', undefined, 'x\n\n' + placeable([], 'use this', [cards[1]!])), [MEDIA_SKILL, EDIT_SKILL]);
});

test('the build puts media in before it is checked, and a fault goes to the repair step', async () => {
  const checked: string[][] = [], told: string[] = [];
  let bad = true;
  const { make } = maker(() => { if (bad) { bad = false; return 'the size is wrong'; } return image(); });
  const done = await runBuild({ ...newBuildSession('a', 'a site with a photo'), skills: [MEDIA_SKILL] }, {
    plan: async () => ({ plan: ['Write it'], skills: ['other'] }), write: async () => page,
    repair: async (_request, _files, failures) => { told.push(...failures); return { [ASSET_LIST]: page[ASSET_LIST].replace('"w":1', '"w":3') }; },
    assets: (files, signal, onMaking) => withAssets(files, make, signal, onMaking),
    check: async (files) => { checked.push(Object.keys(files)); return { failures: [], checked: ['Opened'], unchecked: [] }; }, save: async () => {},
  });
  assert.equal(done.status, 'done');
  assert.deepEqual(done.skills, [MEDIA_SKILL, 'other']);
  assert.match(told.join(), /the size is wrong/);
  assert.ok(checked.at(-1)!.includes('xroga-asset-hero.js') && done.files['xroga-asset-hero.js']);
});
