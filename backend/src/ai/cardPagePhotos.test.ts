import assert from 'node:assert/strict';
import test from 'node:test';
import { addCardPagePhotos } from './cardPagePhotos.js';
import type { PageFetch } from './answerPictures.js';

const page = (finalUrl: string, cover: string): PageFetch => async () => ({
  bytes: Buffer.from(`<html><head><title>Buy Galaxy S26</title><meta property="og:image" content="${cover}"></head><body></body></html>`),
  contentType: 'text/html; charset=utf-8', finalUrl,
}) as never;

const answer = [
  '```cards',
  '# Samsung Galaxy S26 | Android pick',
  '~ Samsung | $799.99 | https://www.samsung.com/us/smartphones/galaxy-s26/',
  '# Apple iPhone 17 | Best value',
  '@ pic-1',
  '~ Apple | $799 | https://www.apple.com/shop/buy-iphone/iphone-17',
  '```',
].join('\n');

test('a card with no photo shows the cover photo of its own seller page, and a card that has one is left alone', async () => {
  const read = page('https://www.samsung.com/us/smartphones/galaxy-s26/', 'https://image.samsung.com/galaxy-s26-front.jpg');
  const result = await addCardPagePhotos(answer, [{ id: 'pic-1', url: 'https://x.test/iphone.jpg', about: 'iPhone', page: 'https://x.test/' }], read);
  assert.match(result.answer, /# Samsung Galaxy S26 \| Android pick\n@ pic-2/);
  assert.equal(result.answer.match(/@ pic-/g)?.length, 2);
  assert.equal(result.pictures.at(-1)?.url, 'https://image.samsung.com/galaxy-s26-front.jpg');
});

test('a page that cannot be read, or is not a page, adds nothing', async () => {
  const failing: PageFetch = async () => { throw new Error('refused'); };
  assert.equal((await addCardPagePhotos(answer, [], failing)).answer.match(/@ pic-/g)?.length, 1);
  const logo = page('https://www.samsung.com/', 'https://image.samsung.com/logo.svg');
  assert.equal((await addCardPagePhotos(answer, [], logo)).answer.match(/@ pic-/g)?.length, 1);
});

test('a card with no page of its own takes its photo from any other page the search found for that item', async () => {
  const bare = '```cards\n# Acer Swift X 16 | Creator pick\n```';
  const read = page('https://reviews.example.com/acer-swift-x-16', 'https://reviews.example.com/img/acer-swift-x-16-front.jpg');
  const result = await addCardPagePhotos(bare, [], read, undefined, async found => found, item => item === 'Acer Swift X 16' ? ['https://reviews.example.com/acer-swift-x-16'] : []);
  assert.match(result.answer, /# Acer Swift X 16 \| Creator pick\n@ pic-1/);
  assert.equal(result.pictures[0]?.url, 'https://reviews.example.com/img/acer-swift-x-16-front.jpg');
});
